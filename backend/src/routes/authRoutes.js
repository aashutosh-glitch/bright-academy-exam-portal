import { z } from 'zod/v3';
import { randomInt } from 'node:crypto';
import { env } from '../config/env.js';
import { redis } from '../db/redis.js';
import { prisma } from '../db/prisma.js';
import { validate } from '../utils/validation.js';
import { AppError, badRequest, forbidden } from '../utils/errors.js';
import { assertGmailEmail, normalizeEmail } from '../utils/emailPolicy.js';
import { assertStrongPassword, hashPassword, verifyPassword, hmacSha256, timingSafeEqual } from '../utils/security.js';
import { audit } from '../utils/audit.js';
import { csrfTokenForSession } from '../middleware/csrf.js';
import { createSession, setSessionCookie, clearSessionCookie, revokeSession } from '../services/sessionService.js';
import { generateTotpSecret, buildTotpUri, verifyTotp } from '../utils/totp.js';
import { sendStudentVerificationCode } from '../services/emailService.js';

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
  password: z.string().min(1),
  mfaCode: z.string().length(6).optional()
});

const emailSchema = z.object({ email: z.string().email().max(255) }).strict();
const emailVerificationSchema = emailSchema.extend({ code: z.string().regex(/^\d{6}$/) }).strict();

async function issueStudentVerificationCode(user) {
  const code = String(randomInt(100000, 1000000));
  await redis.set(`email-verification:${user.id}`, hmacSha256(env.sessionSecret, code), 10 * 60);
  await sendStudentVerificationCode(user.email, code);
}

async function rateLimitLogin(email, ip) {
  const key = `login:${ip}:${normalizeEmail(email)}`;
  let count;
  try {
    count = await Promise.race([
      redis.incrWithExpiry(key, 15 * 60),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Login limiter timed out')), 1500))
    ]);
  } catch {
    throw new AppError(503, 'SERVICE_UNAVAILABLE', 'Login is temporarily unavailable. Try again shortly.');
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
    mfaEnabled: user.mfaEnabled,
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

    const registration = await prisma.$transaction(async tx => {
      if (isTeacherRequest) await tx.$queryRaw`SELECT 1 WHERE pg_advisory_xact_lock(485021, 1) IS NULL`;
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
          status: shouldBootstrapAdmin ? 'ACTIVE' : 'PENDING',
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
    }).catch(error => {
      if (error.code === 'P2002') throw badRequest('Email is already registered');
      throw error;
    });
    const { user, bootstrapAdmin } = registration;

    await audit({
      actorId: user.id,
      action: bootstrapAdmin ? 'INITIAL_ADMIN_CREATED' : isTeacherRequest ? 'TEACHER_REQUESTED' : 'USER_REGISTERED',
      entityType: 'User',
      entityId: user.id,
      request
    });
    if (user.role === 'STUDENT') {
      await issueStudentVerificationCode(user);
      return {
        pending: true,
        emailVerificationRequired: true,
        message: 'A verification code was sent to your Gmail address. It expires in 10 minutes.'
      };
    }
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

  app.post(`${opts.prefix}/verify-email`, { config: { rateLimit: authRateLimit } }, async (request, reply) => {
    const body = validate(emailVerificationSchema, request.body);
    const email = assertGmailEmail(body.email);
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || user.role !== 'STUDENT' || user.status !== 'PENDING') {
      throw forbidden('Invalid or expired verification code');
    }

    const attemptKey = `email-verification-attempts:${user.id}`;
    if (await redis.incrWithExpiry(attemptKey, 15 * 60) > 5) {
      throw forbidden('Too many verification attempts. Request a new code.');
    }
    const storedHash = await redis.get(`email-verification:${user.id}`);
    if (!storedHash || !timingSafeEqual(storedHash, hmacSha256(env.sessionSecret, body.code))) {
      throw forbidden('Invalid or expired verification code');
    }

    const updated = await prisma.user.updateMany({
      where: { id: user.id, role: 'STUDENT', status: 'PENDING' },
      data: { status: 'ACTIVE' }
    });
    if (!updated.count) throw forbidden('Invalid or expired verification code');

    const verifiedUser = await prisma.user.findUnique({
      where: { id: user.id },
      include: { studentProfile: { include: { studentSection: true } }, teacherProfile: true }
    });
    await redis.del(`email-verification:${user.id}`);
    await redis.del(attemptKey);
    await redis.del(`email-verification-resends:${user.id}`);
    await audit({ actorId: user.id, action: 'EMAIL_VERIFIED', entityType: 'User', entityId: user.id, request });
    const session = await createSession({ userId: user.id, request });
    setSessionCookie(reply, session.rawToken, session.expiresAt);
    return { user: publicUser(verifiedUser) };
  });

  app.post(`${opts.prefix}/resend-verification`, { config: { rateLimit: authRateLimit } }, async (request) => {
    const { email: submittedEmail } = validate(emailSchema, request.body);
    const email = assertGmailEmail(submittedEmail);
    const user = await prisma.user.findUnique({ where: { email } });
    if (user?.role === 'STUDENT' && user.status === 'PENDING') {
      if (await redis.incrWithExpiry(`email-verification-resends:${user.id}`, 60 * 60) > 3) {
        throw forbidden('Too many code requests. Try again later.');
      }
      await redis.del(`email-verification-attempts:${user.id}`);
      await issueStudentVerificationCode(user);
    }
    return { ok: true, message: 'If the account needs verification, a new code has been sent.' };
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

    // MFA check
    if (user.mfaEnabled) {
      if (!body.mfaCode) throw forbidden('MFA code required');
      if (!verifyTotp(user.mfaSecret, body.mfaCode)) throw forbidden('Invalid MFA code');
    }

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

  app.get(`${opts.prefix}/csrf`, async (request, reply) => {
    if (!request.auth?.user) throw forbidden('Authentication required');
    const token = csrfTokenForSession(request.cookies?.[env.sessionCookieName]);
    return { csrfToken: token };
  });

  app.post(`${opts.prefix}/logout`, async (request, reply) => {
    await revokeSession(request.cookies?.[env.sessionCookieName]);
    clearSessionCookie(reply);
    return { ok: true };
  });

  // MFA endpoints
  app.post(`${opts.prefix}/mfa/setup`, { preHandler: requireAuth }, async (request) => {
    const secret = generateTotpSecret();
    const user = await prisma.user.findUnique({ where: { id: request.auth.user.id } });
    if (!user) throw forbidden('User not found');
    await redis.set(`mfa:pending:${user.id}`, secret, 5 * 60);
    return { secret, uri: buildTotpUri(user.email, secret) };
  });

  app.post(`${opts.prefix}/mfa/verify`, { preHandler: requireAuth }, async (request) => {
    const body = validate(z.object({ code: z.string().length(6) }).strict(), request.body);
    const secret = await redis.get(`mfa:pending:${request.auth.user.id}`);
    if (!secret) throw forbidden('MFA setup expired. Start setup again.');
    const valid = verifyTotp(secret, body.code);
    if (!valid) throw forbidden('Invalid MFA code');
    await prisma.user.update({
      where: { id: request.auth.user.id },
      data: { mfaSecret: secret, mfaEnabled: true }
    });
    await redis.del(`mfa:pending:${request.auth.user.id}`);
    await audit({ actorId: request.auth.user.id, action: 'MFA_ENABLED', entityType: 'User', entityId: request.auth.user.id, request });
    return { ok: true };
  });

  app.post(`${opts.prefix}/mfa/disable`, { preHandler: requireAuth }, async (request) => {
    const body = z.object({ password: z.string(), mfaCode: z.string().length(6) }).parse(request.body);
    const user = await prisma.user.findUnique({ where: { id: request.auth.user.id } });
    if (!await verifyPassword(user.passwordHash, body.password)) throw forbidden('Invalid password');
    if (!verifyTotp(user.mfaSecret, body.mfaCode)) throw forbidden('Invalid MFA code');
    await prisma.user.update({
      where: { id: request.auth.user.id },
      data: { mfaSecret: null, mfaEnabled: false }
    });
    await audit({ actorId: request.auth.user.id, action: 'MFA_DISABLED', entityType: 'User', entityId: request.auth.user.id, request });
    return { ok: true };
  });
}

import { requireAuth } from '../middleware/auth.js';
