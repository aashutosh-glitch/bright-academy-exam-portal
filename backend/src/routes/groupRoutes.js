import { randomBytes } from 'node:crypto';
import { z } from 'zod/v3';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { requireAuth, requireTeacherOrAdmin } from '../middleware/auth.js';
import { validate } from '../utils/validation.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import { audit } from '../utils/audit.js';
import { normalizeEmail } from '../utils/emailPolicy.js';
import { publishEnrollmentRevocation } from '../websocket/proctorSocket.js';
import { voidActiveAttempts } from '../exam/attemptService.js';
import { assertGroupOwner } from '../utils/examAccess.js';

const groupSchema = z.object({
  name: z.string().min(1).max(140),
  description: z.string().max(500).optional().default(''),
  accessCode: z.string().min(4).max(40).optional(),
  accessMode: z.enum(['CODE', 'ALLOWLIST_CODE', 'APPROVAL_REQUIRED', 'INVITE_ONLY']).default('ALLOWLIST_CODE')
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

function normalizeCode(code) {
  return String(code || '').trim().toUpperCase().replace(/\s+/g, '-');
}

function generateAccessCode(name='FOLDER') {
  const prefix = String(name)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 12) || 'FOLDER';
  return `${prefix}-${randomBytes(8).toString('hex').toUpperCase()}`;
}

function groupShape(group, viewer='staff') {
  const enrollmentStatus = group.enrollmentStatus
    || group.enrollment?.status
    || (Array.isArray(group.enrollments) && group.enrollments.length === 1 ? group.enrollments[0].status : undefined);
  const studentIsActive = viewer !== 'student' || enrollmentStatus === 'ACTIVE';
  const base = {
    id: group.id,
    name: group.folder?.name || group.name,
    folderId: group.folder?.id,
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

const folderSelect = { select: { id: true, name: true } };

const groupInclude = {
  folder: folderSelect,
  allowedStudents: { orderBy: { email: 'asc' } },
  enrollments: {
    include: { user: { select: {
      ...enrollmentUserSelect,
      studentProfile: { select: {
        className: true, section: true, rollNumber: true, studentSection: { select: { name: true } }
      } }
    } } },
    orderBy: { joinedAt: 'desc' }
  },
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
  const previous = await tx.groupAllowedStudent.findMany({ where: { groupId }, select: { email: true, name: true } });
  const previousNames = new Map(previous.map(student => [student.email, student.name]));
  await tx.groupAllowedStudent.deleteMany({ where: { groupId, email: { notIn: normalized.map(student => student.email) } } });
  const added = normalized.filter(student => !previousNames.has(student.email));
  if (added.length) {
    await tx.groupAllowedStudent.createMany({
      data: added.map(student => ({ groupId, ...student })),
      skipDuplicates: true
    });
  }
  for (const { email, name } of normalized) {
    if (previousNames.has(email) && previousNames.get(email) !== name) {
      await tx.groupAllowedStudent.updateMany({ where: { groupId, email }, data: { name } });
    }
  }
  return normalized;
}

async function claimFolderInvitation(tx, groupId, user) {
  const claim = await tx.groupAllowedStudent.updateMany({
    where: {
      groupId, email: normalizeEmail(user.email),
      OR: [{ claimedUserId: null }, { claimedUserId: user.id }]
    },
    data: { claimedUserId: user.id }
  });
  return claim.count === 1;
}

async function syncInviteOnlyEnrollments(tx, groupId, students) {
  const emails = normalizeAllowedStudents(students).map(student => student.email);
  const existingEnrollments = await tx.groupEnrollment.findMany({
    where: { groupId },
    include: { user: { select: { id: true, email: true } } }
  });
  const selectedEmailSet = new Set(emails);
  const boundInvitations = await tx.groupAllowedStudent.findMany({
    where: { groupId, claimedUserId: { not: null } }, select: { claimedUserId: true }
  });
  const boundIds = new Set(boundInvitations.map(invite => invite.claimedUserId));
  const staleEnrollments = existingEnrollments.filter(enrollment => enrollment.status !== 'REVOKED' &&
    !boundIds.has(enrollment.user.id) && !selectedEmailSet.has(normalizeEmail(enrollment.user.email)));
  const revokedUserIds = staleEnrollments.map(enrollment => enrollment.user.id);
  if (staleEnrollments.length) {
    await tx.groupEnrollment.updateMany({
      where: { id: { in: staleEnrollments.map(enrollment => enrollment.id) }, status: { not: 'REVOKED' } },
      data: { status: 'REVOKED' }
    });
    await voidActiveAttempts(tx, {
      userId: { in: revokedUserIds },
      exam: { groupId }
    });
  }
  if (!emails.length) return revokedUserIds;
  const users = await tx.user.findMany({
    where: { role: 'STUDENT', status: 'ACTIVE', email: { in: emails } },
    select: { id: true, email: true },
    orderBy: { email: 'asc' }
  });
  const userIds = [];
  for (const user of users) {
    if (await claimFolderInvitation(tx, groupId, user)) userIds.push(user.id);
  }
  if (!userIds.length) return revokedUserIds;
  await tx.groupEnrollment.createMany({
    data: userIds.map(userId => ({ groupId, userId, status: 'ACTIVE' })),
    skipDuplicates: true
  });
  await tx.groupEnrollment.updateMany({
    where: { groupId, userId: { in: userIds }, status: 'PENDING' },
    data: { status: 'ACTIVE' }
  });
  return revokedUserIds;
}

async function autoActivateInviteOnlyGroupsForUser(user) {
  const email = normalizeEmail(user.email);
  if (!email) return;
  const inviteGroups = await prisma.examGroup.findMany({
    where: {
      accessMode: 'INVITE_ONLY',
      allowedStudents: { some: { email, OR: [{ claimedUserId: null }, { claimedUserId: user.id }] } },
      enrollments: { none: { userId: user.id } }
    },
    select: { id: true },
    orderBy: { id: 'asc' }
  });
  if (!inviteGroups.length) return;
  await prisma.$transaction(async tx => {
    for (const group of inviteGroups) {
      const [current] = await tx.$queryRaw`
        SELECT id FROM "ExamGroup" WHERE id = ${group.id} AND "accessMode" = 'INVITE_ONLY' FOR SHARE
      `;
      if (!current) continue;
      if (!await claimFolderInvitation(tx, group.id, user)) continue;
      await tx.groupEnrollment.createMany({
        data: [{ groupId: group.id, userId: user.id, status: 'ACTIVE' }],
        skipDuplicates: true
      });
    }
  });
}

export async function registerGroupRoutes(app, opts={}) {
  const adminWriteRateLimit = { max: env.adminWriteRateLimitPerMinute, timeWindow: '1 minute' };
  const joinRateLimit = { max: 12, timeWindow: '1 minute' };

  app.get(`${opts.prefix}/:id`, { preHandler: requireTeacherOrAdmin() }, async request => {
    const group = await prisma.examGroup.findUnique({ where: { id: request.params.id }, include: groupInclude });
    assertGroupOwner(request.auth.user, group);
    return { group: groupShape(group) };
  });

  app.get(`${opts.prefix}/mine`, { preHandler: requireAuth }, async (request) => {
    if (request.auth.user.role === 'STUDENT') await autoActivateInviteOnlyGroupsForUser(request.auth.user);
    const enrollments = await prisma.groupEnrollment.findMany({
      where: { userId: request.auth.user.id, status: { in: ['ACTIVE', 'PENDING'] } },
      include: {
        group: {
          include: {
            folder: folderSelect,
            exams: { where: { status: 'PUBLISHED', OR: [{ visibleAt: null }, { visibleAt: { lte: new Date() } }] }, select: { id: true, title: true, subjectName: true, status: true } },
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
    const body = validate(groupWriteSchema.omit({ name: true }).extend({ folderId: z.string().min(1) }), request.body);
    const group = await prisma.$transaction(async (tx) => {
      const folder = await tx.examFolder.findUnique({ where: { id: body.folderId } });
      if (!folder) throw notFound('Exam folder not found');
      assertGroupOwner(request.auth.user, folder);
      if (folder.accessGroupId) throw badRequest('Access is already configured for this folder');
      const accessCode = normalizeCode(body.accessCode || generateAccessCode(folder.name));
      if (await tx.examGroup.findUnique({ where: { accessCode } })) throw badRequest('Access code is already used by another folder');
      const created = await tx.examGroup.create({
        data: {
          name: folder.name,
          description: body.description?.trim() || null,
          accessCode,
          accessMode: body.accessMode,
          createdById: folder.createdById
        }
      });
      const linked = await tx.examFolder.updateMany({
        where: { id: folder.id, accessGroupId: null },
        data: { accessGroupId: created.id }
      });
      if (!linked.count) throw badRequest('Access is already configured for this folder');
      const students = Array.isArray(body.students) ? await replaceAllowedStudents(tx, created.id, body.students) : [];
      if (body.accessMode === 'INVITE_ONLY') await syncInviteOnlyEnrollments(tx, created.id, students);
      return tx.examGroup.findUnique({ where: { id: created.id }, include: groupInclude });
    });
    await audit({ actorId: request.auth.user.id, action: 'GROUP_CREATED', entityType: 'ExamGroup', entityId: group.id, request, after: group });
    return { group: groupShape(group) };
  });

  app.patch(`${opts.prefix}/:id`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(groupWriteSchema.omit({ name: true }).extend({ rotateCode: z.boolean().optional() }).partial(), request.body);
    const existing = await prisma.examGroup.findUnique({ where: { id: request.params.id } });
    assertGroupOwner(request.auth.user, existing);
    const data = {};
    if (body.description !== undefined) data.description = body.description.trim() || null;
    if (body.accessMode !== undefined) data.accessMode = body.accessMode;
    if (body.rotateCode || body.accessCode !== undefined) {
      const accessCode = normalizeCode(body.rotateCode ? generateAccessCode(existing.name) : body.accessCode);
      const duplicate = await prisma.examGroup.findUnique({ where: { accessCode } });
      if (duplicate && duplicate.id !== existing.id) throw badRequest('Access code is already used by another folder');
      data.accessCode = accessCode;
    }
    const { group, revokedUserIds } = await prisma.$transaction(async (tx) => {
      await tx.examGroup.update({
        where: { id: request.params.id },
        data
      });
      const students = Array.isArray(body.students)
        ? await replaceAllowedStudents(tx, request.params.id, body.students)
        : await tx.groupAllowedStudent.findMany({ where: { groupId: request.params.id }, select: { email: true, name: true } });
      const nextMode = body.accessMode || existing.accessMode;
      const revokedUserIds = nextMode === 'INVITE_ONLY' ? await syncInviteOnlyEnrollments(tx, existing.id, students) : [];
      const group = await tx.examGroup.findUnique({ where: { id: existing.id }, include: groupInclude });
      return { group, revokedUserIds };
    });
    for (const userId of revokedUserIds) publishEnrollmentRevocation(app, userId, group.id);
    await audit({ actorId: request.auth.user.id, action: 'GROUP_UPDATED', entityType: 'ExamGroup', entityId: group.id, request, before: existing, after: group });
    return { group: groupShape(group) };
  });

  app.put(`${opts.prefix}/:id/allowed-students`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(allowedStudentsSchema, request.body);
    const group = await prisma.examGroup.findUnique({ where: { id: request.params.id } });
    assertGroupOwner(request.auth.user, group);
    const revokedUserIds = await prisma.$transaction(async tx => {
      const [current] = await tx.$queryRaw`
        SELECT "accessMode"::text FROM "ExamGroup" WHERE id = ${group.id} FOR UPDATE
      `;
      if (!current) throw notFound('Folder access not found');
      const students = await replaceAllowedStudents(tx, group.id, body.students);
      return current.accessMode === 'INVITE_ONLY' ? syncInviteOnlyEnrollments(tx, group.id, students) : [];
    });
    for (const userId of revokedUserIds) publishEnrollmentRevocation(app, userId, group.id);
    const updated = await prisma.examGroup.findUnique({
      where: { id: group.id },
      include: groupInclude
    });
    await audit({ actorId: request.auth.user.id, action: 'GROUP_ALLOWED_STUDENTS_UPDATED', entityType: 'ExamGroup', entityId: group.id, request });
    return { group: groupShape(updated) };
  });

  app.post(`${opts.prefix}/:id/enrollments`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(inviteStudentSchema, request.body);
    const group = await prisma.examGroup.findUnique({ where: { id: request.params.id } });
    assertGroupOwner(request.auth.user, group);
    const email = normalizeEmail(body.email);
    const user = await prisma.user.findUnique({ where: { email, role: 'STUDENT', status: 'ACTIVE' } });
    const updated = await prisma.$transaction(async (tx) => {
      await tx.groupAllowedStudent.upsert({
        where: { groupId_email: { groupId: group.id, email } },
        create: { groupId: group.id, email, name: body.name?.trim() || user?.name || null },
        update: { name: body.name?.trim() || user?.name || null }
      });
      if (user) {
        if (!await claimFolderInvitation(tx, group.id, user)) throw forbidden('This invitation belongs to another account.');
        await tx.groupEnrollment.upsert({
          where: { groupId_userId: { groupId: group.id, userId: user.id } },
          create: { groupId: group.id, userId: user.id, status: body.status },
          update: { status: body.status }
        });
        if (body.status !== 'ACTIVE') await voidActiveAttempts(tx, { userId: user.id, exam: { groupId: group.id } });
      }
      return tx.examGroup.findUnique({ where: { id: group.id }, include: groupInclude });
    });
    if (user && body.status !== 'ACTIVE') publishEnrollmentRevocation(app, user.id, group.id);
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
    assertGroupOwner(request.auth.user, enrollment.group);
    const updated = await prisma.$transaction(async tx => {
      const updated = await tx.groupEnrollment.update({ where: { id: enrollment.id }, data: { status: body.status } });
      if (body.status !== 'ACTIVE') {
        await voidActiveAttempts(tx, { userId: enrollment.userId, exam: { groupId: enrollment.groupId } });
      }
      return updated;
    });
    if (body.status !== 'ACTIVE') publishEnrollmentRevocation(app, enrollment.userId, enrollment.groupId);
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
    if (request.auth.user.role !== 'STUDENT') throw forbidden('Only students can join exam folders');
    const body = validate(joinSchema, request.body);
    const accessCode = normalizeCode(body.accessCode);
    const { group, inviteOnly, enrollment } = await prisma.$transaction(async tx => {
      const [matched] = await tx.$queryRaw`
        SELECT id FROM "ExamGroup" WHERE "accessCode" = ${accessCode} FOR SHARE
      `;
      if (!matched) throw notFound('No folder found for this access code');
      const group = await tx.examGroup.findUnique({
        where: { id: matched.id }, include: { allowedStudents: true, folder: folderSelect }
      });
      if (!group?.folder) throw notFound('No folder found for this access code');
      const email = normalizeEmail(request.auth.user.email);
      const allowed = group.allowedStudents.some(student => student.email === email);
      const inviteOnly = group.accessMode === 'INVITE_ONLY';
      if (!allowed && group.accessMode !== 'CODE') {
        throw forbidden(inviteOnly
          ? 'This folder is invite-only. Ask your teacher to enroll your Gmail.'
          : 'This Gmail is not on the allowed student list for this folder');
      }
      const automatic = group.accessMode !== 'APPROVAL_REQUIRED';
      const identity = { groupId: group.id, userId: request.auth.user.id };
      if (group.accessMode !== 'CODE' && !await claimFolderInvitation(tx, group.id, request.auth.user)) {
        throw forbidden('This invitation belongs to another account.');
      }
      const created = await tx.groupEnrollment.createMany({
        data: [{ ...identity, status: automatic ? 'ACTIVE' : 'PENDING' }],
        skipDuplicates: true
      });
      if (automatic && !created.count) {
        await tx.groupEnrollment.updateMany({
          where: { ...identity, status: 'PENDING' },
          data: { status: 'ACTIVE' }
        });
      }
      return { group, inviteOnly, enrollment: await tx.groupEnrollment.findUniqueOrThrow({ where: { groupId_userId: identity } }) };
    });
    if (enrollment.status === 'REVOKED') throw forbidden('Access was revoked. Ask your teacher to restore it.');
    const active = enrollment.status === 'ACTIVE';
    const action = inviteOnly ? 'GROUP_INVITE_ACCEPTED' : active ? 'GROUP_JOINED' : 'GROUP_JOIN_REQUESTED';
    await audit({ actorId: request.auth.user.id, action, entityType: 'ExamGroup', entityId: group.id, request });
    return {
      enrollment,
      group: groupShape({ ...group, enrollmentStatus: enrollment.status, exams: [], _count: { exams: 0, allowedStudents: group.allowedStudents.length, enrollments: 1 } }, 'student'),
      message: inviteOnly ? 'Invite accepted. Access granted.' : active ? 'Access granted.' : 'Request sent. Your teacher must approve access.'
    };
  });
}
