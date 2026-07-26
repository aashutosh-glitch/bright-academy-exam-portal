import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { env } from '../config/env.js';
import { redis } from '../db/redis.js';
import { prisma } from '../db/prisma.js';
import { validate } from '../utils/validation.js';
import { badRequest, forbidden } from '../utils/errors.js';
import { assertGmailEmail, normalizeEmail } from '../utils/emailPolicy.js';
import { assertStrongPassword, hashPassword, verifyPassword } from '../utils/security.js';
import { audit } from '../utils/audit.js';
import { csrfTokenForSession } from '../middleware/csrf.js';
import { createSession, setSessionCookie, clearSessionCookie, revokeSession } from '../services/sessionService.js';

const registerSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email().max(255),
  password: z.string().min(10).max(160),
  role: z.enum(['STUDENT', 'TEACHER']).default('STUDENT'),
  profile: z.object({
    studentSectionId: z.string().max(120).optional().nullable(),
    className: z.string().max(80).optional(),
    section: z.string().max(20).optional(),
    phone: z.string().max(40).optional(),
    guardian: z.string().max(120).optional(),
    address: z.string().max(240).optional(),
    department: z.string().max(120).optional()
  }).optional()
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1)
});

async function rateLimitLogin(email, ip) {
  const key = `login:${ip}:${normalizeEmail(email)}`;
  const count = await Promise.race([
    redis.incr(key),
    new Promise(resolve => setTimeout(() => resolve(1), 1500))
  ]);
  if (count === 1) {
    await Promise.race([
      redis.expire(key, 15 * 60),
      new Promise(resolve => setTimeout(resolve, 500))
    ]);
  }
  if (count > env.maxLoginAttemptsPer15Min) throw forbidden('Too many login attempts. Try again later.');
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    profileImageData: user.profileImageData,
    role: user.role,
    status: user.status,
    studentProfile: user.studentProfile,
    teacherProfile: user.teacherProfile
  };
}

export async function registerAuthRoutes(app, opts={}) {
  const authRateLimit = { max: env.authRateLimitPerMinute, timeWindow: '1 minute' };

  app.get(`${opts.prefix}/student-sections`, async () => {
    const sections = await prisma.studentSection.findMany({
      select: { id: true, name: true, description: true },
      orderBy: { name: 'asc' }
    });
    return { sections };
  });

  app.get(`${opts.prefix}/bootstrap-status`, async () => {
    const activeAdminCount = await prisma.user.count({
      where: {
        role: { in: ['ADMIN', 'SUPER_ADMIN'] },
        status: 'ACTIVE'
      }
    });
    return {
      initialAdminRequired: activeAdminCount === 0,
      activeAdminCount
    };
  });

  app.post(`${opts.prefix}/register`, { config: { rateLimit: authRateLimit } }, async (request, reply) => {
    const body = validate(registerSchema, request.body);
    try { assertStrongPassword(body.password); } catch (error) { throw badRequest(error.message); }
    const email = assertGmailEmail(body.email);
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) throw badRequest('Email is already registered');
    const isTeacherRequest = body.role === 'TEACHER';
    if (body.role === 'STUDENT') {
      const sectionId = body.profile?.studentSectionId;
      if (!sectionId) throw badRequest('Select your student section before creating an account.');
      const sectionExists = await prisma.studentSection.findUnique({ where: { id: sectionId } });
      if (!sectionExists) throw badRequest('Selected student section is no longer available.');
    }
    const passwordHash = await hashPassword(body.password);

    const { user, bootstrapAdmin } = await prisma.$transaction(async tx => {
      const activeAdminCount = isTeacherRequest
        ? await tx.user.count({
          where: {
            role: { in: ['ADMIN', 'SUPER_ADMIN'] },
            status: 'ACTIVE'
          }
        })
        : 0;
      const shouldBootstrapAdmin = isTeacherRequest && activeAdminCount === 0;
      const createdUser = await tx.user.create({
        data: {
          email,
          name: body.name,
          role: shouldBootstrapAdmin ? 'ADMIN' : body.role,
          status: shouldBootstrapAdmin || !isTeacherRequest ? 'ACTIVE' : 'PENDING',
          passwordHash,
          studentProfile: body.role === 'STUDENT' ? { create: {
            studentSectionId: body.profile?.studentSectionId || null,
            className: body.profile?.className,
            section: body.profile?.section,
            phone: body.profile?.phone,
            guardian: body.profile?.guardian,
            address: body.profile?.address
          } } : undefined,
          teacherProfile: isTeacherRequest ? { create: {
            department: body.profile?.department,
            phone: body.profile?.phone
          } } : undefined
        },
        include: { studentProfile: { include: { studentSection: true } }, teacherProfile: true }
      });
      return { user: createdUser, bootstrapAdmin: shouldBootstrapAdmin };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    await audit({
      actorId: user.id,
      action: bootstrapAdmin ? 'INITIAL_ADMIN_CREATED' : isTeacherRequest ? 'TEACHER_REQUESTED' : 'USER_REGISTERED',
      entityType: 'User',
      entityId: user.id,
      request
    });
    if (isTeacherRequest && !bootstrapAdmin) {
      return {
        pending: true,
        message: 'Teacher account request submitted. An administrator must approve it before sign in.',
        user: publicUser(user)
      };
    }
    const session = await createSession({ userId: user.id, request });
    setSessionCookie(reply, session.rawToken, session.expiresAt);
    return {
      user: publicUser(user),
      bootstrapAdmin,
      message: bootstrapAdmin ? 'Initial administrator account created.' : undefined
    };
  });

  app.post(`${opts.prefix}/login`, { config: { rateLimit: authRateLimit } }, async (request, reply) => {
    const body = validate(loginSchema, request.body);
    const email = assertGmailEmail(body.email);
    await rateLimitLogin(email, request.ip);

    const user = await prisma.user.findUnique({
      where: { email },
      include: { studentProfile: { include: { studentSection: true } }, teacherProfile: true }
    });
    if (!user || user.status !== 'ACTIVE') throw forbidden('Invalid email or password');
    if (!await verifyPassword(user.passwordHash, body.password)) throw forbidden('Invalid email or password');

    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await audit({ actorId: user.id, action: 'USER_LOGIN', entityType: 'User', entityId: user.id, request });
    const session = await createSession({ userId: user.id, request });
    setSessionCookie(reply, session.rawToken, session.expiresAt);
    return { user: publicUser(user) };
  });

  app.get(`${opts.prefix}/me`, async (request) => {
    if (!request.auth?.user) return { user: null };
    return { user: publicUser(request.auth.user) };
  });

  app.get(`${opts.prefix}/csrf`, async (request) => {
    if (!request.auth?.user) throw forbidden('Authentication required');
    return { csrfToken: csrfTokenForSession(request.cookies?.[env.sessionCookieName]) };
  });

  app.post(`${opts.prefix}/logout`, async (request, reply) => {
    await revokeSession(request.cookies?.[env.sessionCookieName]);
    clearSessionCookie(reply);
    return { ok: true };
  });
}
