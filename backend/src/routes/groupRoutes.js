import { z } from 'zod/v3';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { requireAuth, requireTeacherOrAdmin } from '../middleware/auth.js';
import { validate } from '../utils/validation.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import { audit } from '../utils/audit.js';
import { normalizeEmail } from '../utils/emailPolicy.js';
import { assertStudentCanAccessExam } from '../utils/examAccess.js';

const groupSchema = z.object({
  name: z.string().min(2).max(140),
  description: z.string().max(500).optional().default(''),
  accessCode: z.string().min(4).max(40).optional(),
  accessMode: z.enum(['ALLOWLIST_CODE', 'APPROVAL_REQUIRED', 'INVITE_ONLY']).default('ALLOWLIST_CODE')
});

const allowedStudentsSchema = z.object({
  students: z.array(z.object({
    email: z.string().email(),
    name: z.string().max(120).optional().default('')
  })).max(500)
});

const groupWriteSchema = groupSchema.extend({
  students: allowedStudentsSchema.shape.students.optional()
});

const joinSchema = z.object({
  accessCode: z.string().min(4).max(80)
});

const enrollmentStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'PENDING', 'REVOKED'])
});

const inviteStudentSchema = z.object({
  email: z.string().email(),
  name: z.string().max(120).optional().default(''),
  status: z.enum(['ACTIVE', 'PENDING']).optional().default('ACTIVE')
});

const groupExamAssignmentSchema = z.object({
  examIds: z.array(z.string().min(1)).max(500).default([])
});



function normalizeCode(code) {
  return String(code || '').trim().toUpperCase().replace(/\s+/g, '-');
}

function generateAccessCode(name='GROUP') {
  const prefix = String(name)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 12) || 'GROUP';
  return `${prefix}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

function groupShape(group, viewer='staff') {
  const enrollmentStatus = group.enrollmentStatus
    || group.enrollment?.status
    || (Array.isArray(group.enrollments) && group.enrollments.length === 1 ? group.enrollments[0].status : undefined);
  const studentIsActive = viewer !== 'student' || enrollmentStatus === 'ACTIVE';
  const base = {
    id: group.id,
    name: group.name,
    description: group.description || '',
    accessCode: viewer === 'staff' ? group.accessCode : undefined,
    accessMode: group.accessMode,
    enrollmentStatus,
    examCount: group._count?.exams ?? group.exams?.length ?? 0,
    allowedCount: group._count?.allowedStudents ?? group.allowedStudents?.length ?? 0,
    enrolledCount: group._count?.enrollments ?? group.enrollments?.length ?? 0,
    exams: studentIsActive ? (group.exams || []) : []
  };
  if (viewer === 'staff') {
    base.allowedStudents = (group.allowedStudents || []).map(student => ({
      id: student.id,
      email: student.email,
      name: student.name || ''
    }));
    base.enrollments = (group.enrollments || []).map(enrollment => ({
      id: enrollment.id,
      status: enrollment.status,
      user: enrollment.user
    }));
  }
  return base;
}

const enrollmentUserSelect = {
  id: true,
  name: true,
  email: true,
  status: true,
  profileImageData: true
};

const groupInclude = {
  allowedStudents: { orderBy: { email: 'asc' } },
  enrollments: { include: { user: { select: enrollmentUserSelect } }, orderBy: { joinedAt: 'desc' } },
  exams: { select: { id: true, title: true, subjectName: true, status: true } },
  _count: { select: { exams: true, allowedStudents: true, enrollments: true } }
};

function normalizeAllowedStudents(students=[]) {
  const deduped = new Map();
  students.forEach(student => {
    const email = normalizeEmail(student.email);
    if (email) deduped.set(email, { email, name: student.name?.trim() || null });
  });
  return Array.from(deduped.values());
}

async function replaceAllowedStudents(tx, groupId, students) {
  const normalized = normalizeAllowedStudents(students);
  await tx.groupAllowedStudent.deleteMany({ where: { groupId } });
  if (normalized.length) {
    await tx.groupAllowedStudent.createMany({
      data: normalized.map(student => ({
        groupId,
        email: student.email,
        name: student.name
      })),
      skipDuplicates: true
    });
  }
  return normalized;
}

async function syncInviteOnlyEnrollments(tx, groupId, students) {
  const emails = normalizeAllowedStudents(students).map(student => student.email);
  const existingEnrollments = await tx.groupEnrollment.findMany({
    where: { groupId },
    include: { user: { select: { id: true, email: true } } }
  });
  const selectedEmailSet = new Set(emails);
  const staleEnrollmentIds = existingEnrollments
    .filter(enrollment => !selectedEmailSet.has(normalizeEmail(enrollment.user?.email)))
    .map(enrollment => enrollment.id);
  if (staleEnrollmentIds.length) {
    await tx.groupEnrollment.deleteMany({ where: { id: { in: staleEnrollmentIds } } });
  }
  if (!emails.length) return;
  const users = await tx.user.findMany({
    where: { role: 'STUDENT', email: { in: emails } },
    select: { id: true }
  });
  if (!users.length) return;
  await tx.groupEnrollment.createMany({
    data: users.map(user => ({ groupId, userId: user.id, status: 'ACTIVE' })),
    skipDuplicates: true
  });
  await tx.groupEnrollment.updateMany({
    where: { groupId, userId: { in: users.map(user => user.id) } },
    data: { status: 'ACTIVE' }
  });
}

async function autoActivateInviteOnlyGroupsForUser(user) {
  const email = normalizeEmail(user.email);
  if (!email) return;
  const inviteGroups = await prisma.examGroup.findMany({
    where: {
      accessMode: 'INVITE_ONLY',
      allowedStudents: { some: { email } },
      enrollments: { none: { userId: user.id } }
    },
    select: { id: true }
  });
  if (!inviteGroups.length) return;
  await prisma.groupEnrollment.createMany({
    data: inviteGroups.map(group => ({ groupId: group.id, userId: user.id, status: 'ACTIVE' })),
    skipDuplicates: true
  });
}

export async function registerGroupRoutes(app, opts={}) {
  const adminWriteRateLimit = { max: env.adminWriteRateLimitPerMinute, timeWindow: '1 minute' };
  const joinRateLimit = { max: 12, timeWindow: '1 minute' };
  const assertGroupOwner = (request, group) => {
    if (!group) throw notFound('Access group not found');
    if (group.createdById !== request.auth.user.id && !['ADMIN', 'SUPER_ADMIN'].includes(request.auth.user.role)) {
      throw forbidden('Insufficient permissions');
    }
  };

  app.get(opts.prefix, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const groups = await prisma.examGroup.findMany({
      where: ['ADMIN', 'SUPER_ADMIN'].includes(request.auth.user.role) ? {} : { createdById: request.auth.user.id },
      include: {
        allowedStudents: { orderBy: { email: 'asc' } },
        enrollments: { include: { user: { select: enrollmentUserSelect } }, orderBy: { joinedAt: 'desc' } },
        exams: { select: { id: true, title: true, subjectName: true, status: true } },
        _count: { select: { exams: true, allowedStudents: true, enrollments: true } }
      },
      orderBy: { updatedAt: 'desc' }
    });
    return { groups: groups.map(group => groupShape(group)) };
  });

  app.get(`${opts.prefix}/mine`, { preHandler: requireAuth }, async (request) => {
    if (request.auth.user.role === 'STUDENT') await autoActivateInviteOnlyGroupsForUser(request.auth.user);
    const enrollments = await prisma.groupEnrollment.findMany({
      where: { userId: request.auth.user.id, status: { in: ['ACTIVE', 'PENDING'] } },
      include: {
        group: {
          include: {
            exams: { select: { id: true, title: true, subjectName: true, status: true } },
            _count: { select: { exams: true, allowedStudents: true, enrollments: true } }
          }
        }
      },
      orderBy: { joinedAt: 'desc' }
    });
    return {
      groups: enrollments.map(enrollment => groupShape({
        ...enrollment.group,
        enrollmentStatus: enrollment.status
      }, 'student'))
    };
  });

  app.post(opts.prefix, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(groupWriteSchema, request.body);
    const accessCode = normalizeCode(body.accessCode || generateAccessCode(body.name));
    const existing = await prisma.examGroup.findUnique({ where: { accessCode } });
    if (existing) throw badRequest('Access code is already used by another group');
    const group = await prisma.$transaction(async (tx) => {
      const created = await tx.examGroup.create({
        data: {
          name: body.name.trim(),
          description: body.description?.trim() || null,
          accessCode,
          accessMode: body.accessMode,
          createdById: request.auth.user.id
        }
      });
      const students = Array.isArray(body.students) ? await replaceAllowedStudents(tx, created.id, body.students) : [];
      if (body.accessMode === 'INVITE_ONLY') await syncInviteOnlyEnrollments(tx, created.id, students);
      return tx.examGroup.findUnique({ where: { id: created.id }, include: groupInclude });
    });
    await audit({ actorId: request.auth.user.id, action: 'GROUP_CREATED', entityType: 'ExamGroup', entityId: group.id, request, after: group });
    return { group: groupShape(group) };
  });

  app.patch(`${opts.prefix}/:id`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(groupWriteSchema.partial(), request.body);
    const existing = await prisma.examGroup.findUnique({ where: { id: request.params.id } });
    assertGroupOwner(request, existing);
    const data = {};
    if (body.name !== undefined) data.name = body.name.trim();
    if (body.description !== undefined) data.description = body.description.trim() || null;
    if (body.accessMode !== undefined) data.accessMode = body.accessMode;
    if (body.accessCode !== undefined) {
      const accessCode = normalizeCode(body.accessCode);
      const duplicate = await prisma.examGroup.findUnique({ where: { accessCode } });
      if (duplicate && duplicate.id !== existing.id) throw badRequest('Access code is already used by another group');
      data.accessCode = accessCode;
    }
    const group = await prisma.$transaction(async (tx) => {
      await tx.examGroup.update({
        where: { id: request.params.id },
        data
      });
      const students = Array.isArray(body.students)
        ? await replaceAllowedStudents(tx, request.params.id, body.students)
        : await tx.groupAllowedStudent.findMany({ where: { groupId: request.params.id }, select: { email: true, name: true } });
      const nextMode = body.accessMode || existing.accessMode;
      if (nextMode === 'INVITE_ONLY') await syncInviteOnlyEnrollments(tx, request.params.id, students);
      return tx.examGroup.findUnique({ where: { id: request.params.id }, include: groupInclude });
    });
    await audit({ actorId: request.auth.user.id, action: 'GROUP_UPDATED', entityType: 'ExamGroup', entityId: group.id, request, before: existing, after: group });
    return { group: groupShape(group) };
  });

  app.delete(`${opts.prefix}/:id`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const existing = await prisma.examGroup.findUnique({ where: { id: request.params.id } });
    assertGroupOwner(request, existing);
    await prisma.examGroup.delete({ where: { id: existing.id } });
    await audit({ actorId: request.auth.user.id, action: 'GROUP_DELETED', entityType: 'ExamGroup', entityId: existing.id, severity: 'WARNING', request, before: existing });
    return { ok: true };
  });

  app.put(`${opts.prefix}/:id/allowed-students`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(allowedStudentsSchema, request.body);
    const group = await prisma.examGroup.findUnique({ where: { id: request.params.id } });
    assertGroupOwner(request, group);
    await prisma.$transaction(async (tx) => {
      const students = await replaceAllowedStudents(tx, group.id, body.students);
      if (group.accessMode === 'INVITE_ONLY') await syncInviteOnlyEnrollments(tx, group.id, students);
    });
    const updated = await prisma.examGroup.findUnique({
      where: { id: group.id },
      include: groupInclude
    });
    await audit({ actorId: request.auth.user.id, action: 'GROUP_ALLOWED_STUDENTS_UPDATED', entityType: 'ExamGroup', entityId: group.id, request });
    return { group: groupShape(updated) };
  });

  app.put(`${opts.prefix}/:id/exams`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(groupExamAssignmentSchema, request.body);
    const group = await prisma.examGroup.findUnique({ where: { id: request.params.id } });
    assertGroupOwner(request, group);
    const examIds = [...new Set(body.examIds)];
    if (examIds.length) {
      const exams = await prisma.exam.findMany({
        where: { id: { in: examIds } },
        select: { id: true, createdById: true }
      });
      if (exams.length !== examIds.length) throw badRequest('One or more selected exams were not found');
      if (!['ADMIN', 'SUPER_ADMIN'].includes(request.auth.user.role) && exams.some(exam => exam.createdById !== request.auth.user.id)) {
        throw forbidden('Insufficient permissions');
      }
    }
    const updated = await prisma.$transaction(async (tx) => {
      await tx.exam.updateMany({
        where: {
          groupId: group.id,
          ...(!['ADMIN', 'SUPER_ADMIN'].includes(request.auth.user.role) ? { createdById: request.auth.user.id } : {}),
          ...(examIds.length ? { id: { notIn: examIds } } : {})
        },
        data: { groupId: null }
      });
      if (examIds.length) {
        await tx.exam.updateMany({
          where: { id: { in: examIds } },
          data: { groupId: group.id }
        });
      }
      return tx.examGroup.findUnique({ where: { id: group.id }, include: groupInclude });
    });
    await audit({
      actorId: request.auth.user.id,
      action: 'GROUP_EXAMS_ASSIGNED',
      entityType: 'ExamGroup',
      entityId: group.id,
      request,
      after: { examIds }
    });
    return { group: groupShape(updated) };
  });

  app.post(`${opts.prefix}/:id/enrollments`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(inviteStudentSchema, request.body);
    const group = await prisma.examGroup.findUnique({ where: { id: request.params.id } });
    assertGroupOwner(request, group);
    const email = normalizeEmail(body.email);
    const user = await prisma.user.findUnique({ where: { email } });
    const updated = await prisma.$transaction(async (tx) => {
      await tx.groupAllowedStudent.upsert({
        where: { groupId_email: { groupId: group.id, email } },
        create: { groupId: group.id, email, name: body.name?.trim() || user?.name || null },
        update: { name: body.name?.trim() || user?.name || null }
      });
      if (user) {
        await tx.groupEnrollment.upsert({
          where: { groupId_userId: { groupId: group.id, userId: user.id } },
          create: { groupId: group.id, userId: user.id, status: body.status },
          update: { status: body.status }
        });
      }
      return tx.examGroup.findUnique({ where: { id: group.id }, include: groupInclude });
    });
    await audit({
      actorId: request.auth.user.id,
      action: user ? 'GROUP_STUDENT_ENROLLED' : 'GROUP_STUDENT_INVITED',
      entityType: 'ExamGroup',
      entityId: group.id,
      request,
      after: { email, status: user ? body.status : 'INVITED_EMAIL_ONLY' }
    });
    return {
      group: groupShape(updated),
      message: user
        ? 'Student enrollment updated.'
        : 'Gmail added to the invite list. The student will be enrolled after creating an account.'
    };
  });

  app.patch(`${opts.prefix}/:groupId/enrollments/:enrollmentId`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(enrollmentStatusSchema, request.body);
    const enrollment = await prisma.groupEnrollment.findUnique({
      where: { id: request.params.enrollmentId },
      include: { group: true, user: { select: enrollmentUserSelect } }
    });
    if (!enrollment || enrollment.groupId !== request.params.groupId) throw notFound('Enrollment request not found');
    assertGroupOwner(request, enrollment.group);
    const updated = await prisma.groupEnrollment.update({
      where: { id: enrollment.id },
      data: { status: body.status }
    });
    const group = await prisma.examGroup.findUnique({
      where: { id: request.params.groupId },
      include: groupInclude
    });
    await audit({
      actorId: request.auth.user.id,
      action: `GROUP_ENROLLMENT_${body.status}`,
      entityType: 'GroupEnrollment',
      entityId: updated.id,
      request,
      before: enrollment,
      after: updated
    });
    return { group: groupShape(group) };
  });

  app.post(`${opts.prefix}/join`, { preHandler: requireAuth, config: { rateLimit: joinRateLimit } }, async (request) => {
    if (request.auth.user.role !== 'STUDENT') throw forbidden('Only students can join exam groups');
    const body = validate(joinSchema, request.body);
    const accessCode = normalizeCode(body.accessCode);
    const group = await prisma.examGroup.findUnique({
      where: { accessCode },
      include: { allowedStudents: true }
    });
    if (!group) throw notFound('No exam group found for this access code');
    const email = normalizeEmail(request.auth.user.email);
    const allowed = group.allowedStudents.some(student => student.email === email);
    if (group.accessMode === 'INVITE_ONLY') {
      if (!allowed) throw forbidden('This group is invite-only. Ask your teacher to enroll your Gmail.');
      const enrollment = await prisma.groupEnrollment.upsert({
        where: { groupId_userId: { groupId: group.id, userId: request.auth.user.id } },
        create: { groupId: group.id, userId: request.auth.user.id, status: 'ACTIVE' },
        update: { status: 'ACTIVE' }
      });
      await audit({ actorId: request.auth.user.id, action: 'GROUP_INVITE_ACCEPTED', entityType: 'ExamGroup', entityId: group.id, request });
      return {
        enrollment,
        group: groupShape({ ...group, enrollmentStatus: 'ACTIVE', exams: [], _count: { exams: 0, allowedStudents: group.allowedStudents.length, enrollments: 1 } }, 'student'),
        message: 'Invite accepted. Access granted.'
      };
    }
    if (!allowed) {
      throw forbidden('This Gmail is not on the allowed student list for this exam group');
    }
    const status = group.accessMode === 'APPROVAL_REQUIRED' ? 'PENDING' : 'ACTIVE';
    const enrollment = await prisma.groupEnrollment.upsert({
      where: { groupId_userId: { groupId: group.id, userId: request.auth.user.id } },
      create: { groupId: group.id, userId: request.auth.user.id, status },
      update: { status: status === 'ACTIVE' ? 'ACTIVE' : undefined }
    });
    await audit({ actorId: request.auth.user.id, action: status === 'ACTIVE' ? 'GROUP_JOINED' : 'GROUP_JOIN_REQUESTED', entityType: 'ExamGroup', entityId: group.id, request });
    return {
      enrollment,
      group: groupShape({ ...group, exams: [], _count: { exams: 0, allowedStudents: group.allowedStudents.length, enrollments: 1 } }, 'student'),
      message: status === 'ACTIVE' ? 'Access granted.' : 'Request sent. Your teacher must approve access.'
    };
  });
}
