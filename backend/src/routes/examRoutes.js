import { z } from 'zod';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { requireAuth, requireTeacherOrAdmin } from '../middleware/auth.js';
import { validate } from '../utils/validation.js';
import { badRequest, notFound } from '../utils/errors.js';
import { audit } from '../utils/audit.js';
import { assertTeacherOwnsExam } from '../utils/examAccess.js';

const examSchema = z.object({
  title: z.string().min(3).max(180),
  groupId: z.string().optional().nullable(),
  subjectName: z.string().min(2).max(120),
  durationMinutes: z.number().int().min(5).max(360),
  totalMarks: z.number().int().min(1).max(1000).default(100),
  passMarks: z.number().int().min(1).max(1000).default(40),
  timerEnabled: z.boolean().default(true),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).default('DRAFT'),
  reviewEnabled: z.boolean().default(false)
});

function assertReasonableExamDates(startAt, endAt) {
  const currentYear = new Date().getFullYear();
  const minYear = currentYear - 1;
  const maxYear = currentYear + 5;
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
    throw badRequest('Start and end date must be valid');
  }
  if (startAt.getFullYear() < minYear || startAt.getFullYear() > maxYear || endAt.getFullYear() < minYear || endAt.getFullYear() > maxYear) {
    throw badRequest(`Exam dates must be between ${minYear} and ${maxYear}`);
  }
  if (endAt <= startAt) throw badRequest('End time must be after start time');
}

function assertReasonableMarks(totalMarks, passMarks) {
  if (passMarks > totalMarks) throw badRequest('Pass marks cannot be higher than total marks');
}

function examPublicShape(exam, includeKeys=false) {
  return {
    ...exam,
    group: exam.group ? {
      id: exam.group.id,
      name: exam.group.name,
      accessMode: exam.group.accessMode
    } : null,
    questions: exam.questions?.map(q => ({
      id: q.id,
      type: q.type,
      text: q.text,
      imageData: q.imageData,
      options: q.options,
      points: q.points,
      sortOrder: q.sortOrder,
      remark: includeKeys ? q.remark : undefined,
      remarkImageData: includeKeys ? q.remarkImageData : undefined,
      remarkVideoUrl: includeKeys ? q.remarkVideoUrl : undefined,
      correctKeys: includeKeys ? q.correctKeys : undefined
    }))
  };
}

export async function registerExamRoutes(app, opts={}) {
  const adminWriteRateLimit = { max: env.adminWriteRateLimitPerMinute, timeWindow: '1 minute' };
  const examOwnerWhere = (request) => ['ADMIN', 'SUPER_ADMIN'].includes(request.auth.user.role)
    ? {}
    : { createdById: request.auth.user.id };

  app.get(opts.prefix, { preHandler: requireAuth }, async (request) => {
    const isStaff = ['TEACHER', 'ADMIN', 'SUPER_ADMIN'].includes(request.auth.user.role);
    const studentExamAccess = {
      OR: [
        { groupId: null },
        {
          group: {
            enrollments: {
              some: {
                userId: request.auth.user.id,
                status: 'ACTIVE'
              }
            }
          }
        }
      ]
    };
    const exams = await prisma.exam.findMany({
      where: isStaff ? examOwnerWhere(request) : {
        AND: [
          { status: 'PUBLISHED' },
          studentExamAccess,
          {
            OR: [
              { endAt: { gt: new Date() } },
              { timerEnabled: false }
            ]
          }
        ]
      },
      include: {
        group: true,
        questions: { orderBy: { sortOrder: 'asc' } }
      },
      orderBy: { startAt: 'asc' }
    });
    return { exams: exams.map(exam => examPublicShape(exam, isStaff)) };
  });

  app.post(opts.prefix, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(examSchema, request.body);
    const startAt = new Date(body.startAt);
    const endAt = new Date(body.endAt);
    assertReasonableExamDates(startAt, endAt);
    assertReasonableMarks(body.totalMarks, body.passMarks);
    if (body.groupId) {
      const group = await prisma.examGroup.findUnique({ where: { id: body.groupId } });
      if (!group) throw badRequest('Selected access group was not found');
    }

    const recentDuplicate = await prisma.exam.findFirst({
      where: {
        createdById: request.auth.user.id,
        title: body.title,
        groupId: body.groupId || null,
        subjectName: body.subjectName,
        durationMinutes: body.durationMinutes,
        totalMarks: body.totalMarks,
        passMarks: body.passMarks,
        timerEnabled: body.timerEnabled,
        startAt,
        endAt,
        createdAt: { gte: new Date(Date.now() - 30_000) }
      },
      orderBy: { createdAt: 'desc' }
    });
    if (recentDuplicate) return { exam: recentDuplicate, duplicateSuppressed: true };

    const exam = await prisma.exam.create({
      data: {
        title: body.title,
        groupId: body.groupId || null,
        subjectName: body.subjectName,
        durationMinutes: body.durationMinutes,
        totalMarks: body.totalMarks,
        passMarks: body.passMarks,
        timerEnabled: body.timerEnabled,
        startAt,
        endAt,
        status: body.status,
        reviewEnabled: body.reviewEnabled,
        createdById: request.auth.user.id,
        publishedAt: body.status === 'PUBLISHED' ? new Date() : null
      }
    });
    await audit({ actorId: request.auth.user.id, action: 'EXAM_CREATED', entityType: 'Exam', entityId: exam.id, request, after: exam });
    return { exam };
  });

  app.patch(`${opts.prefix}/:id`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(examSchema.partial(), request.body);
    const existing = await prisma.exam.findUnique({ where: { id: request.params.id } });
    assertTeacherOwnsExam(request.auth.user, existing);
    const startAt = body.startAt ? new Date(body.startAt) : existing.startAt;
    const endAt = body.endAt ? new Date(body.endAt) : existing.endAt;
    assertReasonableExamDates(startAt, endAt);
    assertReasonableMarks(body.totalMarks ?? existing.totalMarks, body.passMarks ?? existing.passMarks);
    if (body.groupId) {
      const group = await prisma.examGroup.findUnique({ where: { id: body.groupId } });
      if (!group) throw badRequest('Selected access group was not found');
    }

    const exam = await prisma.exam.update({
      where: { id: request.params.id },
      data: {
        ...body,
        groupId: body.groupId === undefined ? existing.groupId : (body.groupId || null),
        startAt,
        endAt,
        publishedAt: body.status === 'PUBLISHED' && existing.status !== 'PUBLISHED' ? new Date() : existing.publishedAt
      }
    });
    await audit({ actorId: request.auth.user.id, action: 'EXAM_UPDATED', entityType: 'Exam', entityId: exam.id, request, before: existing, after: exam });
    return { exam };
  });

  app.delete(`${opts.prefix}/:id`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const existing = await prisma.exam.findUnique({ where: { id: request.params.id } });
    assertTeacherOwnsExam(request.auth.user, existing);
    await prisma.exam.delete({ where: { id: request.params.id } });
    await audit({ actorId: request.auth.user.id, action: 'EXAM_DELETED', entityType: 'Exam', entityId: existing.id, severity: 'WARNING', request, before: existing });
    return { ok: true };
  });

  app.post(`${opts.prefix}/:id/publish`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const existing = await prisma.exam.findUnique({ where: { id: request.params.id } });
    assertTeacherOwnsExam(request.auth.user, existing);
    const questionCount = await prisma.question.count({ where: { examId: request.params.id } });
    if (!questionCount) throw badRequest('Add at least one question before publishing');
    const exam = await prisma.exam.update({
      where: { id: request.params.id },
      data: { status: 'PUBLISHED', publishedAt: new Date() }
    });
    await audit({ actorId: request.auth.user.id, action: 'EXAM_PUBLISHED', entityType: 'Exam', entityId: exam.id, request });
    return { exam };
  });


}

