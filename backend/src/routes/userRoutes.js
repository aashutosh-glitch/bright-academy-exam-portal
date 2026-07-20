import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { requireTeacherOrAdmin } from '../middleware/auth.js';
import { validate } from '../utils/validation.js';
import { badRequest, notFound } from '../utils/errors.js';
import { assertGmailEmail } from '../utils/emailPolicy.js';
import { assertStrongPassword, hashPassword } from '../utils/security.js';
import { audit } from '../utils/audit.js';

const userSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email().max(255),
  role: z.enum(['STUDENT', 'TEACHER']).default('STUDENT'),
  password: z.string().min(10).max(160).optional(),
  status: z.enum(['PENDING', 'ACTIVE', 'DISABLED', 'LOCKED']).optional(),
  profile: z.object({
    className: z.string().max(80).optional().nullable(),
    section: z.string().max(20).optional().nullable(),
    phone: z.string().max(40).optional().nullable(),
    guardian: z.string().max(120).optional().nullable(),
    address: z.string().max(240).optional().nullable(),
    rollNumber: z.string().max(60).optional().nullable(),
    department: z.string().max(120).optional().nullable()
  }).optional().default({})
});

const resetPasswordSchema = z.object({
  password: z.string().min(10).max(160)
});

const bulkSchema = z.object({
  users: z.array(userSchema.extend({
    password: z.string().min(10).max(160)
  })).min(1).max(500)
});

function userShape(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    studentProfile: user.studentProfile,
    teacherProfile: user.teacherProfile,
    attemptCount: user._count?.attempts || 0,
    violationCount: user.attempts?.reduce((sum, attempt) => sum + attempt.violationCount, 0) || 0
  };
}

function userInclude() {
  return {
    studentProfile: true,
    teacherProfile: true,
    attempts: { select: { violationCount: true } },
    _count: { select: { attempts: true } }
  };
}

async function createManagedUser(body, actorId, request) {
  try { assertStrongPassword(body.password); } catch (error) { throw badRequest(error.message); }
  const email = assertGmailEmail(body.email);
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw badRequest(`Email already exists: ${email}`);

  const user = await prisma.user.create({
    data: {
      email,
      name: body.name,
      role: body.role,
      status: body.status || 'ACTIVE',
      passwordHash: await hashPassword(body.password),
      studentProfile: body.role === 'STUDENT' ? { create: {
        className: body.profile.className,
        section: body.profile.section,
        phone: body.profile.phone,
        guardian: body.profile.guardian,
        address: body.profile.address,
        rollNumber: body.profile.rollNumber
      } } : undefined,
      teacherProfile: body.role === 'TEACHER' ? { create: {
        department: body.profile.department,
        phone: body.profile.phone
      } } : undefined
    },
    include: userInclude()
  });
  await audit({ actorId, action: 'USER_CREATED', entityType: 'User', entityId: user.id, request });
  return user;
}

export async function registerUserRoutes(app, opts={}) {
  app.get(opts.prefix, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const query = String(request.query?.q || '').trim();
    const role = request.query?.role ? String(request.query.role).toUpperCase() : '';
    const status = request.query?.status ? String(request.query.status).toUpperCase() : '';
    const take = Math.min(Number(request.query?.limit || 100), 500);
    const where = {
      ...(query ? {
        OR: [
          { name: { contains: query, mode: 'insensitive' } },
          { email: { contains: query, mode: 'insensitive' } }
        ]
      } : {}),
      ...(['STUDENT', 'TEACHER', 'ADMIN', 'SUPER_ADMIN'].includes(role) ? { role } : {}),
      ...(['PENDING', 'ACTIVE', 'DISABLED', 'LOCKED'].includes(status) ? { status } : {})
    };

    const users = await prisma.user.findMany({
      where,
      include: userInclude(),
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
      take
    });
    return { users: users.map(userShape) };
  });

  app.post(opts.prefix, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const body = validate(userSchema.extend({ password: z.string().min(10).max(160) }), request.body);
    const user = await createManagedUser(body, request.auth.user.id, request);
    return { user: userShape(user) };
  });

  app.patch(`${opts.prefix}/:id`, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const body = validate(userSchema.partial(), request.body);
    const existing = await prisma.user.findUnique({ where: { id: request.params.id } });
    if (!existing) throw notFound('User not found');

    const role = body.role || existing.role;
    const email = body.email ? assertGmailEmail(body.email) : '';
    const data = {
      ...(body.name ? { name: body.name } : {}),
      ...(email ? { email } : {}),
      ...(body.role ? { role } : {}),
      ...(body.status ? { status: body.status } : {})
    };

    const profile = body.profile || {};
    if (role === 'STUDENT') {
      data.studentProfile = {
        upsert: {
          create: profile,
          update: profile
        }
      };
    }
    if (role === 'TEACHER') {
      data.teacherProfile = {
        upsert: {
          create: { department: profile.department, phone: profile.phone },
          update: { department: profile.department, phone: profile.phone }
        }
      };
    }

    const user = await prisma.user.update({
      where: { id: existing.id },
      data,
      include: userInclude()
    });
    await audit({ actorId: request.auth.user.id, action: 'USER_UPDATED', entityType: 'User', entityId: user.id, request, before: existing });
    return { user: userShape(user) };
  });

  app.post(`${opts.prefix}/:id/reset-password`, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const body = validate(resetPasswordSchema, request.body);
    try { assertStrongPassword(body.password); } catch (error) { throw badRequest(error.message); }
    const user = await prisma.user.update({
      where: { id: request.params.id },
      data: { passwordHash: await hashPassword(body.password) },
      include: userInclude()
    });
    await prisma.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit({ actorId: request.auth.user.id, action: 'PASSWORD_RESET', entityType: 'User', entityId: user.id, request });
    return { user: userShape(user) };
  });

  app.post(`${opts.prefix}/:id/approve`, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const existing = await prisma.user.findUnique({ where: { id: request.params.id } });
    if (!existing) throw notFound('User not found');
    if (existing.role !== 'TEACHER') throw badRequest('Only teacher accounts require approval.');

    const user = await prisma.user.update({
      where: { id: existing.id },
      data: { status: 'ACTIVE' },
      include: userInclude()
    });
    await audit({
      actorId: request.auth.user.id,
      action: 'TEACHER_APPROVED',
      entityType: 'User',
      entityId: user.id,
      request,
      before: existing
    });
    return { user: userShape(user) };
  });

  app.post(`${opts.prefix}/:id/force-logout`, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const user = await prisma.user.findUnique({ where: { id: request.params.id } });
    if (!user) throw notFound('User not found');
    await prisma.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit({ actorId: request.auth.user.id, action: 'FORCE_LOGOUT', entityType: 'User', entityId: user.id, request });
    return { ok: true };
  });

  app.post(`${opts.prefix}/bulk`, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const body = validate(bulkSchema, request.body);
    const created = [];
    const errors = [];
    for (const [index, row] of body.users.entries()) {
      try {
        created.push(userShape(await createManagedUser(row, request.auth.user.id, request)));
      } catch (error) {
        errors.push({ index, email: row.email, message: error.message });
      }
    }
    return { created, errors };
  });
}
