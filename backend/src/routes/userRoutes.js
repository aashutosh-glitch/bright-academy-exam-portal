import { z } from 'zod/v3';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { redis } from '../db/redis.js';
import { requireTeacherOrAdmin, requireAdmin } from '../middleware/auth.js';
import { validate } from '../utils/validation.js';
import { AppError, badRequest, notFound, forbidden } from '../utils/errors.js';
import { assertGmailEmail, normalizeEmail } from '../utils/emailPolicy.js';
import { assertStrongPassword, hashPassword } from '../utils/security.js';
import { audit } from '../utils/audit.js';
import { revokeAllUserSessions } from '../services/sessionService.js';

const userSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email().max(255),
  role: z.enum(['STUDENT', 'TEACHER']).default('STUDENT'),
  password: z.string().min(10).max(160).optional(),
  status: z.enum(['PENDING', 'ACTIVE', 'DISABLED', 'LOCKED']).optional(),
  profile: z.object({
    studentSectionId: z.string().max(120).optional().nullable(),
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

const studentSectionSchema = z.object({
  name: z.string().min(2).max(120),
  description: z.string().max(240).optional().nullable()
});

function userShape(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    profileImageData: user.profileImageData,
    role: user.role,
    status: user.status,
    lastLoginAt: user.lastLoginAt,
    lastLoginIp: user.lastLoginIp,
    mfaEnabled: user.mfaEnabled,
    createdAt: user.createdAt,
    studentProfile: user.studentProfile,
    teacherProfile: user.teacherProfile,
    attemptCount: user._count?.attempts || 0,
    violationCount: user.attempts?.reduce((sum, attempt) => sum + attempt.violationCount, 0) || 0
  };
}

function userInclude() {
  return {
    studentProfile: { include: { studentSection: true } },
    teacherProfile: true,
    attempts: { select: { violationCount: true } },
    _count: { select: { attempts: true } }
  };
}

function studentSectionShape(section) {
  return {
    id: section.id,
    name: section.name,
    description: section.description || '',
    studentCount: section._count?.students || 0,
    createdAt: section.createdAt,
    updatedAt: section.updatedAt
  };
}

function isStaffRole(role) {
  return ['TEACHER', 'ADMIN', 'SUPER_ADMIN'].includes(role);
}

function assertCanManageAccount(actor, target) {
  if (actor.role !== 'SUPER_ADMIN' && ['ADMIN', 'SUPER_ADMIN'].includes(target.role)) {
    throw forbidden('Only a super-admin can manage administrator accounts.');
  }
}

async function assertStaffAccountCanBeRestricted(tx, existing, actorId, nextStatus) {
  if (existing.id === actorId) throw badRequest('You cannot restrict your own signed-in account.');
  if (!isStaffRole(existing.role) || nextStatus === 'ACTIVE') return;
  const remaining = await tx.user.count({
    where: {
      id: { not: existing.id },
      role: existing.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : { in: ['TEACHER', 'ADMIN', 'SUPER_ADMIN'] },
      status: 'ACTIVE'
    }
  });
  if (!remaining) throw badRequest(existing.role === 'SUPER_ADMIN'
    ? 'At least one active super-admin must remain.' : 'At least one active teacher/admin account must remain.');
}

function studentProfilePayload(profile={}) {
  return {
    studentSectionId: profile.studentSectionId || null,
    className: profile.className,
    section: profile.section,
    phone: profile.phone,
    guardian: profile.guardian,
    address: profile.address,
    rollNumber: profile.rollNumber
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
      studentProfile: body.role === 'STUDENT' ? { create: studentProfilePayload(body.profile) } : undefined,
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
  const adminWriteRateLimit = { max: env.adminWriteRateLimitPerMinute, timeWindow: '1 minute' };

  app.get(opts.prefix, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const query = String(request.query?.q || '').trim();
    const role = request.query?.role ? String(request.query.role).toUpperCase() : '';
    const status = request.query?.status ? String(request.query.status).toUpperCase() : '';
    const studentSectionId = String(request.query?.studentSectionId || '').trim();
    const take = Math.min(Number(request.query?.limit || 100), 500);
    const where = {
      ...(query ? {
        OR: [
          { name: { contains: query, mode: 'insensitive' } },
          { email: { contains: query, mode: 'insensitive' } }
        ]
      } : {}),
      ...(['STUDENT', 'TEACHER', 'ADMIN', 'SUPER_ADMIN'].includes(role) ? { role } : {}),
      ...(role === 'STAFF' ? { role: { in: ['TEACHER', 'ADMIN', 'SUPER_ADMIN'] } } : {}),
      ...(['PENDING', 'ACTIVE', 'DISABLED', 'LOCKED'].includes(status) ? { status } : {}),
      ...(studentSectionId ? { studentProfile: { studentSectionId } } : {}),
      ...(role === 'TEACHER' && status === 'PENDING' ? { emailVerifiedAt: { not: null } } : {})
    };

    const users = await prisma.user.findMany({
      where,
      include: userInclude(),
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
      take
    });
    return { users: users.map(userShape) };
  });

  app.get(`${opts.prefix}/sections`, { preHandler: requireTeacherOrAdmin() }, async () => {
    const sections = await prisma.studentSection.findMany({
      include: { _count: { select: { students: true } } },
      orderBy: { name: 'asc' }
    });
    return { sections: sections.map(studentSectionShape) };
  });

  app.post(`${opts.prefix}/sections`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(studentSectionSchema, request.body);
    const section = await prisma.studentSection.create({
      data: {
        name: body.name.trim(),
        description: body.description?.trim() || null
      },
      include: { _count: { select: { students: true } } }
    });
    await audit({ actorId: request.auth.user.id, action: 'STUDENT_SECTION_CREATED', entityType: 'StudentSection', entityId: section.id, request });
    return { section: studentSectionShape(section) };
  });

  app.patch(`${opts.prefix}/sections/:id`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(studentSectionSchema.partial(), request.body);
    const existing = await prisma.studentSection.findUnique({ where: { id: request.params.id } });
    if (!existing) throw notFound('Student section not found');
    const section = await prisma.studentSection.update({
      where: { id: existing.id },
      data: {
        ...(body.name ? { name: body.name.trim() } : {}),
        ...(body.description !== undefined ? { description: body.description?.trim() || null } : {})
      },
      include: { _count: { select: { students: true } } }
    });
    await audit({ actorId: request.auth.user.id, action: 'STUDENT_SECTION_UPDATED', entityType: 'StudentSection', entityId: section.id, request, before: existing, after: section });
    return { section: studentSectionShape(section) };
  });

  app.delete(`${opts.prefix}/sections/:id`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const existing = await prisma.studentSection.findUnique({ where: { id: request.params.id } });
    if (!existing) throw notFound('Student section not found');
    await prisma.studentSection.delete({ where: { id: existing.id } });
    await audit({ actorId: request.auth.user.id, action: 'STUDENT_SECTION_DELETED', entityType: 'StudentSection', entityId: existing.id, severity: 'WARNING', request, before: existing });
    return { ok: true };
  });

  app.post(opts.prefix, { preHandler: requireAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(userSchema.extend({ password: z.string().min(10).max(160) }), request.body);
    const user = await createManagedUser(body, request.auth.user.id, request);
    return { user: userShape(user) };
  });

  app.patch(`${opts.prefix}/:id`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(userSchema.partial(), request.body);
    const actor = request.auth.user;
    const { user, existing } = await prisma.$transaction(async tx => {
      const existing = await tx.user.findUnique({ where: { id: request.params.id } });
      if (!existing) throw notFound('User not found');
      assertCanManageAccount(actor, existing);
      if (actor.role === 'TEACHER' && (existing.role !== 'STUDENT' ||
          (body.role && body.role !== existing.role) || (body.status && body.status !== existing.status) ||
          (body.email && normalizeEmail(body.email) !== existing.email))) {
        throw forbidden('Teachers can edit student profile details only.');
      }
      if (existing.role === 'TEACHER' && existing.status === 'PENDING' &&
          ((body.status === 'ACTIVE' && !existing.emailVerifiedAt) || (body.email && normalizeEmail(body.email) !== existing.email))) {
        throw forbidden('A pending teacher must verify their Gmail before approval.');
      }
      if (body.status && body.status !== existing.status && body.status !== 'ACTIVE') {
        await assertStaffAccountCanBeRestricted(tx, existing, actor.id, body.status);
      }

      if (body.role && ['ADMIN', 'SUPER_ADMIN'].includes(existing.role)) {
        throw badRequest('Administrator roles cannot be changed here.');
      }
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
        const studentProfile = studentProfilePayload(profile);
        data.studentProfile = {
          upsert: {
            create: studentProfile,
            update: studentProfile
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

      const user = await tx.user.update({ where: { id: existing.id }, data, include: userInclude() });
      if ((body.status && body.status !== 'ACTIVE') || (body.role && body.role !== existing.role)) {
        await revokeAllUserSessions(user.id, tx);
      }
      return { user, existing };
    }, { isolationLevel: 'Serializable' });
    const action = body.status && body.status !== existing.status
      ? body.status === 'ACTIVE'
        ? 'USER_ENABLED'
        : `USER_${body.status}`
      : 'USER_UPDATED';
    await audit({ actorId: request.auth.user.id, action, entityType: 'User', entityId: user.id, request, before: existing, after: user });
    return { user: userShape(user) };
  });

  app.post(`${opts.prefix}/:id/reset-password`, { preHandler: requireAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(resetPasswordSchema, request.body);
    try { assertStrongPassword(body.password); } catch (error) { throw badRequest(error.message); }
    const passwordHash = await hashPassword(body.password);
    const user = await prisma.$transaction(async tx => {
      const target = await tx.user.findUnique({ where: { id: request.params.id } });
      if (!target) throw notFound('User not found');
      assertCanManageAccount(request.auth.user, target);
      const changed = await tx.user.update({ where: { id: target.id, role: target.role }, data: { passwordHash }, include: userInclude() });
      await revokeAllUserSessions(changed.id, tx);
      return changed;
    });
    await audit({ actorId: request.auth.user.id, action: 'PASSWORD_RESET', entityType: 'User', entityId: user.id, request });
    return { user: userShape(user) };
  });

  for (const decision of ['approve', 'decline']) {
    app.post(`${opts.prefix}/:id/${decision}`, { preHandler: requireAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
      const approved = decision === 'approve';
      const user = await prisma.user.update({
        where: { id: request.params.id, role: 'TEACHER', status: 'PENDING', emailVerifiedAt: { not: null } },
        data: { status: approved ? 'ACTIVE' : 'DISABLED' },
        include: userInclude()
      }).catch(error => {
        if (error.code === 'P2025') throw badRequest('This teacher request is no longer pending or the Gmail address is unverified.');
        throw error;
      });
      await audit({
        actorId: request.auth.user.id,
        action: approved ? 'TEACHER_APPROVED' : 'TEACHER_DECLINED',
        entityType: 'User',
        entityId: user.id,
        request,
        before: { status: 'PENDING' },
        after: { status: user.status }
      });
      return { user: userShape(user) };
    });
  }

  app.post(`${opts.prefix}/:id/force-logout`, { preHandler: requireAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const user = await prisma.user.findUnique({ where: { id: request.params.id } });
    if (!user) throw notFound('User not found');
    assertCanManageAccount(request.auth.user, user);
    await revokeAllUserSessions(user.id);
    await audit({ actorId: request.auth.user.id, action: 'FORCE_LOGOUT', entityType: 'User', entityId: user.id, request });
    return { ok: true };
  });

  app.post(`${opts.prefix}/:id/reset-login`, { preHandler: requireAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const student = await prisma.user.findUnique({ where: { id: request.params.id }, select: { id: true, email: true, role: true } });
    if (!student || student.role !== 'STUDENT') throw notFound('Student not found');
    const clearedAttempts = await redis.clearLoginAttempts(normalizeEmail(student.email));
    await audit({ actorId: request.auth.user.id, action: 'LOGIN_BLOCK_RESET', entityType: 'User', entityId: student.id, request });
    return {
      success: true,
      message: clearedAttempts ? 'Student login block successfully reset.' : 'No active login block found.',
      clearedAttempts
    };
  });

  app.delete(`${opts.prefix}/:id`, { preHandler: requireAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const actor = request.auth.user;
    const existing = await prisma.$transaction(async tx => {
      const target = await tx.user.findUnique({ where: { id: request.params.id } });
      if (!target) throw notFound('User not found');
      assertCanManageAccount(actor, target);
      if (target.role === 'TEACHER' && actor.role !== 'SUPER_ADMIN') {
        const creator = await tx.auditLog.findFirst({
          where: { entityType: 'User', entityId: target.id, action: { in: ['USER_CREATED', 'TEACHER_APPROVED'] } },
          orderBy: { createdAt: 'asc' }, select: { actorId: true }
        });
        if (creator?.actorId !== actor.id) throw forbidden('Only the staff member who created or approved this teacher can remove them.');
      }
      await assertStaffAccountCanBeRestricted(tx, target, actor.id, 'DELETED');
      await tx.exam.updateMany({ where: { createdById: target.id }, data: { createdById: actor.id } });
      await tx.user.delete({ where: { id: target.id, role: target.role } });
      return target;
    }, { isolationLevel: 'Serializable' });
    await audit({
      actorId: request.auth.user.id,
      action: 'USER_DELETED',
      entityType: 'User',
      entityId: existing.id,
      severity: 'WARNING',
      request,
      before: existing
    });
    return { ok: true };
  });

  app.post(`${opts.prefix}/bulk`, { preHandler: requireAdmin(), config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (request) => {
    const body = validate(bulkSchema, request.body);
    const created = [];
    const errors = [];
    for (const [index, row] of body.users.entries()) {
      try {
        created.push(userShape(await createManagedUser(row, request.auth.user.id, request)));
      } catch (error) {
        if (!(error instanceof AppError)) request.log.error({ index, code: error.code || 'USER_IMPORT_FAILED' }, 'User import row failed');
        errors.push({ index, email: row.email, message: error instanceof AppError ? error.message : 'Could not import this user.' });
      }
    }
    return { created, errors };
  });
}
