import { invalidateStudentPaper } from './studentPaper.js';
import { listMissedExams } from './missedExams.js';
import { z } from 'zod/v3';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { requireAuth, requireTeacherOrAdmin } from '../middleware/auth.js';
import { validate } from '../utils/validation.js';
import { badRequest, notFound } from '../utils/errors.js';
import { audit } from '../utils/audit.js';
import { assertTeacherOwnsExam, studentExamAccessWhere } from '../utils/examAccess.js';

const examSchema = z.object({
  title: z.string().min(3).max(180),
  groupId: z.string().optional().nullable(),
  folderId: z.string().optional().nullable(),
  confirmAccessChange: z.boolean().optional(),
  subjectName: z.string().min(2).max(120),
  examType: z.enum(['WEEKLY', 'MOCK']).default('WEEKLY'),
  durationMinutes: z.number().int().min(5).max(360),
  totalMarks: z.number().int().min(1).max(1000).default(100),
  passMarks: z.number().int().min(1).max(1000).default(40),
  timerEnabled: z.boolean().default(true),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).default('DRAFT'),
  visibleAt: z.string().datetime().nullable().optional(),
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

async function assertQuestionMarksMatch(prismaClient, examId, totalMarks) {
  const result = await prismaClient.question.aggregate({ where: { examId }, _count: { _all: true }, _sum: { points: true } });
  if (!result._count._all) throw badRequest('Add at least one question before publishing');
  if (Math.abs(Number(result._sum.points || 0) - Number(totalMarks)) > 0.000001) {
    throw badRequest(`Question marks must total ${totalMarks} before publishing`);
  }
}

function examSummaryShape(exam, includeFolder = false) {
  const { _count, questions, group, folder, ...summary } = exam;
  return {
    ...summary,
    questionCount: _count.questions,
    group: group ? { id: group.id, name: group.name, accessMode: group.accessMode } : null,
    ...(includeFolder ? { folder: folder ? { id: folder.id, name: folder.name } : null } : {})
  };
}

export async function registerExamRoutes(app, opts={}) {
  const adminWriteRateLimit = { max: env.adminWriteRateLimitPerMinute, timeWindow: '1 minute' };
  const examOwnerWhere = (request) => ['ADMIN', 'SUPER_ADMIN'].includes(request.auth.user.role)
    ? {}
    : { createdById: request.auth.user.id };

  app.get(opts.prefix, { preHandler: requireAuth }, async (request) => {
    const isStaff = ['TEACHER', 'ADMIN', 'SUPER_ADMIN'].includes(request.auth.user.role);
    const missed = isStaff ? [] : await listMissedExams({ studentId: request.auth.user.id });
    const missedIds = new Set(missed.map(row => row.examId));
    const exams = await prisma.exam.findMany({
      where: isStaff ? examOwnerWhere(request) : {
        AND: [
          { status: 'PUBLISHED' },
          { OR: [{ visibleAt: null }, { visibleAt: { lte: new Date() } }] },
          studentExamAccessWhere(request.auth.user.id),
          {
            OR: [
              { endAt: { gt: new Date() } },
              { timerEnabled: false },
              { id: { in: [...missedIds] } }
            ]
          }
        ]
      },
      include: {
        group: { select: { id: true, name: true, accessMode: true } },
        folder: { select: { id: true, name: true } },
        _count: { select: { questions: true } }
      },
      orderBy: { startAt: 'asc' }
    });
    return { exams: exams.map(exam => ({ ...examSummaryShape(exam, true), missed: missedIds.has(exam.id) })) };
  });

  app.post(opts.prefix, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(examSchema, request.body);
    const startAt = new Date(body.startAt);
    const endAt = body.timerEnabled ? new Date(startAt.getTime() + body.durationMinutes * 60000) : new Date(body.endAt);
    assertReasonableExamDates(startAt, endAt);
    assertReasonableMarks(body.totalMarks, body.passMarks);
    if (body.status === 'PUBLISHED') throw badRequest('Add questions before publishing the exam');
    if (body.groupId) throw badRequest('Set exam access through its folder');
    const folder = body.folderId ? await prisma.examFolder.findUnique({ where: { id: body.folderId } }) : null;
    if (body.folderId && (!folder || folder.createdById !== request.auth.user.id)) throw badRequest('Selected folder is unavailable');

    const recentDuplicate = await prisma.exam.findFirst({
      where: {
        createdById: request.auth.user.id,
        title: body.title,
        groupId: folder?.accessGroupId || null,
        folderId: body.folderId || null,
        subjectName: body.subjectName,
        examType: body.examType,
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
        groupId: folder?.accessGroupId || null,
        folderId: body.folderId || null,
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
        ,visibleAt: body.visibleAt ? new Date(body.visibleAt) : null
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
    const timed = body.timerEnabled ?? existing.timerEnabled;
    const endAt = timed
      ? new Date(startAt.getTime() + (body.durationMinutes ?? existing.durationMinutes) * 60000)
      : body.endAt ? new Date(body.endAt) : existing.endAt;
    assertReasonableExamDates(startAt, endAt);
    assertReasonableMarks(body.totalMarks ?? existing.totalMarks, body.passMarks ?? existing.passMarks);
    if (body.groupId !== undefined && body.groupId !== existing.groupId) throw badRequest('Set exam access through its folder');
    if (body.folderId !== undefined && body.folderId !== existing.folderId) {
      const destination = body.folderId ? await prisma.examFolder.findUnique({ where: { id: body.folderId } }) : null;
      if (body.folderId && (!destination || destination.createdById !== existing.createdById)) throw badRequest('Selected folder is unavailable');
      const accessChanges = (destination?.accessGroupId || null) !== existing.groupId;
      if (accessChanges && !body.confirmAccessChange) throw badRequest('Confirm the change to student access before moving this paper');
    }
    const { groupId, confirmAccessChange, ...changes } = body;
    const totalMarksChanged = body.totalMarks !== undefined && body.totalMarks !== existing.totalMarks;
    if (body.status === 'PUBLISHED' || (existing.status === 'PUBLISHED' && totalMarksChanged)) {
      await assertQuestionMarksMatch(prisma, existing.id, body.totalMarks ?? existing.totalMarks);
    }

    const updateExam = prisma.exam.update({
      where: { id: request.params.id },
      data: {
        ...changes,
        folderId: body.folderId === undefined ? existing.folderId : (body.folderId || null),
        examType: body.examType ?? existing.examType,
        startAt,
        endAt,
        publishedAt: body.status === 'PUBLISHED' && existing.status !== 'PUBLISHED' ? new Date() : existing.publishedAt
        ,visibleAt: body.visibleAt === undefined ? existing.visibleAt : (body.visibleAt ? new Date(body.visibleAt) : null)
      }
    });
    const [exam] = await prisma.$transaction([
      updateExam,
      ...(timed && (existing.endAt.getTime() !== endAt.getTime() || !existing.timerEnabled)
        ? [prisma.examAttempt.updateMany({
            where: { examId: existing.id, status: { in: ['STARTED', 'IN_PROGRESS'] } },
            data: { serverEndAt: endAt }
          })]
        : [])
    ]);
    invalidateStudentPaper(exam.id);
    await audit({ actorId: request.auth.user.id, action: 'EXAM_UPDATED', entityType: 'Exam', entityId: exam.id, request, before: existing, after: exam });
    return { exam };
  });

  app.delete(`${opts.prefix}/:id`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const existing = await prisma.exam.findUnique({ where: { id: request.params.id } });
    assertTeacherOwnsExam(request.auth.user, existing);
    await prisma.exam.delete({ where: { id: request.params.id } });
    invalidateStudentPaper(existing.id);
    await audit({ actorId: request.auth.user.id, action: 'EXAM_DELETED', entityType: 'Exam', entityId: existing.id, severity: 'WARNING', request, before: existing });
    return { ok: true };
  });

  app.post(`${opts.prefix}/:id/publish`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const existing = await prisma.exam.findUnique({ where: { id: request.params.id } });
    assertTeacherOwnsExam(request.auth.user, existing);
    await assertQuestionMarksMatch(prisma, request.params.id, existing.totalMarks);
    const exam = await prisma.exam.update({
      where: { id: request.params.id },
      data: { status: 'PUBLISHED', publishedAt: new Date() }
    });
    invalidateStudentPaper(exam.id);
    await audit({ actorId: request.auth.user.id, action: 'EXAM_PUBLISHED', entityType: 'Exam', entityId: exam.id, request });
    return { exam };
  });

  app.post(`${opts.prefix}/:id/copy`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(z.object({
      title: z.string().min(3).max(180), folderId: z.string().optional().nullable(),
      startAt: z.string().datetime(), durationMinutes: z.number().int().min(5).max(360),
      timerEnabled: z.boolean(), reviewEnabled: z.boolean().default(false)
    }), request.body);
    const source = await prisma.exam.findUnique({ where: { id: request.params.id }, include: { questions: { orderBy: { sortOrder: 'asc' } } } });
    assertTeacherOwnsExam(request.auth.user, source);
    const folder = body.folderId ? await prisma.examFolder.findUnique({ where: { id: body.folderId } }) : null;
    if (body.folderId && (!folder || folder.createdById !== request.auth.user.id)) throw badRequest('Selected folder is unavailable');
    const startAt = new Date(body.startAt);
    const endAt = new Date(startAt.getTime() + body.durationMinutes * 60000);
    assertReasonableExamDates(startAt, endAt);
    const exam = await prisma.$transaction(async tx => {
      const copy = await tx.exam.create({ data: {
        title: body.title, subjectName: source.subjectName, examType: source.examType,
        durationMinutes: body.durationMinutes,
        totalMarks: source.totalMarks, passMarks: source.passMarks, timerEnabled: body.timerEnabled,
        startAt, endAt, reviewEnabled: body.reviewEnabled, status: 'DRAFT', createdById: request.auth.user.id,
        folderId: body.folderId || null, groupId: folder?.accessGroupId || null
      } });
      if (source.questions.length) await tx.question.createMany({ data: source.questions.map(({ id, ...question }) => ({ ...question, examId: copy.id })) });
      return copy;
    });
    await audit({ actorId: request.auth.user.id, action: 'EXAM_COPIED', entityType: 'Exam', entityId: exam.id, request, after: exam });
    return { exam };
  });


}

