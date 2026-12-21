import { listMissedExams } from '../services/missedExams.js';
import { endOpenMockAttempts } from '../services/attemptService.js';
import { z } from 'zod/v3';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { requireAuth, requireTeacherOrAdmin } from '../middleware/auth.js';
import { validate } from '../utils/validation.js';
import { badRequest, notFound } from '../utils/errors.js';
import { audit } from '../utils/audit.js';
import { assertGroupOwner, assertTeacherOwnsExam } from '../utils/examAccess.js';
import { lockedMocks, personalEndAt, studentSectionId, subjectKey, withSchedule } from '../utils/examSchedule.js';

const examSchema = z.object({
  title: z.string().min(3).max(180),
  groupId: z.string().optional().nullable(),
  folderId: z.string().optional().nullable(),
  subjectName: z.string().min(2).max(120),
  durationMinutes: z.number().int().min(5).max(360),
  totalMarks: z.number().int().min(1).max(1000).default(100),
  passMarks: z.number().int().min(1).max(1000).default(40),
  timerEnabled: z.boolean().default(true),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).default('DRAFT'),
  reviewEnabled: z.boolean().default(false),
  // WEEKLY and MOCK papers never expire: their dates live in per-section schedules. null = old-style paper.
  kind: z.enum(['WEEKLY', 'MOCK']).nullable().optional()
});

const scheduleSchema = z.object({
  startAt: z.string().datetime(),
  endAt: z.string().datetime().nullable().optional(),
  durationMinutes: z.number().int().min(5).max(360),
  mockNumber: z.number().int().min(1).max(99).optional()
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
    const missed = isStaff ? [] : await listMissedExams({ studentId: request.auth.user.id });
    const missedIds = [...new Set(missed.map(row => row.examId))];
    const sectionId = isStaff ? null : await studentSectionId(request.auth.user.id);
    const now = new Date();
    const exams = await prisma.exam.findMany({
      where: isStaff ? examOwnerWhere(request) : {
        AND: [
          { status: 'PUBLISHED' },
          studentExamAccess,
          {
            OR: [
              // Old-style papers keep their own dates.
              { kind: null, OR: [{ endAt: { gt: now } }, { timerEnabled: false }, { id: { in: missedIds } }] },
              // Weekly tests and mocks appear only through the student's section schedule.
              ...(sectionId ? [{
                NOT: { kind: null },
                schedules: { some: { sectionId, OR: [{ endAt: null }, { endAt: { gt: now } }, { examId: { in: missedIds } }] } }
              }] : [])
            ]
          }
        ]
      },
      include: {
        group: { select: { id: true, name: true, accessMode: true } },
        ...(isStaff ? {
          folder: { select: { id: true, name: true } },
          schedules: {
            select: { id: true, sectionId: true, startAt: true, endAt: true, durationMinutes: true, mockNumber: true, answersReleasedAt: true,
              section: { select: { name: true } }, _count: { select: { attempts: true } } },
            orderBy: { startAt: 'asc' }
          }
        } : sectionId ? { schedules: { where: { sectionId } } } : {}),
        _count: { select: { questions: true } }
      },
      orderBy: { startAt: 'asc' }
    });
    if (isStaff) return { exams: exams.map(exam => ({ ...examSummaryShape(exam, true), missed: false })) };
    const studentExams = exams.map(({ schedules, ...exam }) => ({
      ...examSummaryShape(withSchedule(exam, exam.kind ? schedules?.[0] : null)),
      missed: missedIds.includes(exam.id)
    }));
    const locks = await lockedMocks(request.auth.user.id, sectionId, studentExams);
    for (const exam of studentExams) exam.lockedBy = locks.get(exam.id) ?? null;
    return { exams: studentExams.sort((a, b) => a.startAt - b.startAt) };
  });

  app.post(opts.prefix, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(examSchema, request.body);
    const kind = body.kind || null;
    // Weekly tests and mocks are always timed per student; their paper-level dates are only placeholders.
    if (kind) body.timerEnabled = true;
    const startAt = new Date(body.startAt);
    const endAt = body.timerEnabled ? new Date(startAt.getTime() + body.durationMinutes * 60000) : new Date(body.endAt);
    if (!kind) assertReasonableExamDates(startAt, endAt);
    assertReasonableMarks(body.totalMarks, body.passMarks);
    if (body.groupId) {
      const group = await prisma.examGroup.findUnique({ where: { id: body.groupId } });
      assertGroupOwner(request.auth.user, group);
    }
    if (body.folderId) {
      const folder = await prisma.examFolder.findUnique({ where: { id: body.folderId } });
      if (!folder || folder.createdById !== request.auth.user.id) throw badRequest('Selected folder is unavailable');
    }

    const recentDuplicate = await prisma.exam.findFirst({
      where: {
        createdById: request.auth.user.id,
        title: body.title,
        groupId: body.groupId || null,
        folderId: body.folderId || null,
        subjectName: body.subjectName,
        kind,
        durationMinutes: body.durationMinutes,
        totalMarks: body.totalMarks,
        passMarks: body.passMarks,
        timerEnabled: body.timerEnabled,
        ...(kind ? {} : { startAt, endAt }),
        createdAt: { gte: new Date(Date.now() - 30_000) }
      },
      orderBy: { createdAt: 'desc' }
    });
    if (recentDuplicate) return { exam: recentDuplicate, duplicateSuppressed: true };

    const exam = await prisma.exam.create({
      data: {
        title: body.title,
        groupId: body.groupId || null,
        folderId: body.folderId || null,
        subjectName: body.subjectName,
        kind,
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
    const kind = body.kind === undefined ? existing.kind : body.kind;
    if (existing.kind && !kind) throw badRequest('A weekly test or mock cannot go back to old-style dates');
    // A weekly test or mock keeps its placeholder dates; its real dates are in the section schedules.
    const startAt = kind ? existing.startAt : body.startAt ? new Date(body.startAt) : existing.startAt;
    const timed = kind ? true : body.timerEnabled ?? existing.timerEnabled;
    const endAt = kind ? existing.endAt : timed
      ? new Date(startAt.getTime() + (body.durationMinutes ?? existing.durationMinutes) * 60000)
      : body.endAt ? new Date(body.endAt) : existing.endAt;
    if (!kind) assertReasonableExamDates(startAt, endAt);
    assertReasonableMarks(body.totalMarks ?? existing.totalMarks, body.passMarks ?? existing.passMarks);
    if (body.groupId && body.groupId !== existing.groupId) {
      const group = await prisma.examGroup.findUnique({ where: { id: body.groupId } });
      assertGroupOwner(request.auth.user, group);
    }
    if (body.folderId) {
      const folder = await prisma.examFolder.findUnique({ where: { id: body.folderId } });
      if (!folder || folder.createdById !== existing.createdById) throw badRequest('Selected folder is unavailable');
    }

    const updateExam = prisma.exam.update({
      where: { id: request.params.id },
      data: {
        ...body,
        groupId: body.groupId === undefined ? existing.groupId : (body.groupId || null),
        folderId: body.folderId === undefined ? existing.folderId : (body.folderId || null),
        kind,
        timerEnabled: timed,
        ...(kind ? { durationMinutes: existing.durationMinutes } : {}),
        startAt,
        endAt,
        publishedAt: body.status === 'PUBLISHED' && existing.status !== 'PUBLISHED' ? new Date() : existing.publishedAt
      }
    });
    const [exam] = await prisma.$transaction([
      updateExam,
      ...(!kind && timed && (existing.endAt.getTime() !== endAt.getTime() || !existing.timerEnabled)
        ? [prisma.examAttempt.updateMany({
            where: { examId: existing.id, status: { in: ['STARTED', 'IN_PROGRESS'] } },
            data: { serverEndAt: endAt }
          })]
        : [])
    ]);
    if (!exam.timerEnabled && exam.reviewEnabled) await endOpenMockAttempts(exam.id);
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

  // Schedule (or reschedule) a weekly test or mock for one section.
  app.put(`${opts.prefix}/:id/schedules/:sectionId`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(scheduleSchema, request.body);
    const exam = await prisma.exam.findUnique({ where: { id: request.params.id } });
    assertTeacherOwnsExam(request.auth.user, exam);
    if (!exam.kind) throw badRequest('Set the paper type to Weekly test or Mock before scheduling it');
    const section = await prisma.studentSection.findUnique({ where: { id: request.params.sectionId } });
    if (!section) throw notFound('Student section not found');
    const startAt = new Date(body.startAt);
    const length = body.durationMinutes * 60000;
    const mock = exam.kind === 'MOCK';
    // A mock is on demand: the closing date is optional. A weekly test closes at start + length.
    const endAt = !mock ? new Date(startAt.getTime() + length) : body.endAt ? new Date(body.endAt) : null;
    assertReasonableExamDates(startAt, endAt ?? new Date(startAt.getTime() + length));
    if (endAt && endAt.getTime() - startAt.getTime() < length) throw badRequest('The mock must stay open at least as long as the paper takes');
    const mockNumber = mock ? body.mockNumber : null;
    if (mock && !mockNumber) throw badRequest('Give this mock a number (Mock 1, 2, 3...) so students sit them in order');
    if (mock) {
      const sameNumber = await prisma.examSchedule.findMany({
        where: { sectionId: section.id, mockNumber, examId: { not: exam.id }, exam: { kind: 'MOCK' } },
        select: { exam: { select: { title: true, subjectName: true } } }
      });
      const clash = sameNumber.find(row => subjectKey(row.exam.subjectName) === subjectKey(exam.subjectName));
      if (clash) throw badRequest(`Mock ${mockNumber} for ${exam.subjectName} in this section is already "${clash.exam.title}". Pick another number.`);
    }

    const where = { examId_sectionId: { examId: exam.id, sectionId: section.id } };
    const before = await prisma.examSchedule.findUnique({ where });
    const schedule = await prisma.$transaction(async tx => {
      const saved = await tx.examSchedule.upsert({
        where,
        create: { examId: exam.id, sectionId: section.id, startAt, endAt, durationMinutes: body.durationMinutes, mockNumber },
        update: { startAt, endAt, durationMinutes: body.durationMinutes, mockNumber }
      });
      // Students already sitting follow the new times under the same rule.
      const sitting = await tx.examAttempt.findMany({
        where: { scheduleId: saved.id, status: { in: ['STARTED', 'IN_PROGRESS'] } },
        select: { id: true, startedAt: true }
      });
      for (const attempt of sitting) {
        await tx.examAttempt.update({ where: { id: attempt.id }, data: { serverEndAt: personalEndAt(saved, attempt.startedAt) } });
      }
      return saved;
    });
    await audit({ actorId: request.auth.user.id, action: 'EXAM_SCHEDULE_SAVED', entityType: 'ExamSchedule', entityId: schedule.id, request, before, after: schedule });
    return { schedule };
  });

  app.delete(`${opts.prefix}/:id/schedules/:sectionId`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const exam = await prisma.exam.findUnique({ where: { id: request.params.id } });
    assertTeacherOwnsExam(request.auth.user, exam);
    const schedule = await prisma.examSchedule.findUnique({
      where: { examId_sectionId: { examId: exam.id, sectionId: request.params.sectionId } },
      include: { _count: { select: { attempts: true } } }
    });
    if (!schedule) throw notFound('Schedule not found');
    if (schedule._count.attempts) throw badRequest('Students in this section have already started this paper, so the schedule stays with their results. Change its dates instead.');
    await prisma.examSchedule.delete({ where: { id: schedule.id } });
    await audit({ actorId: request.auth.user.id, action: 'EXAM_SCHEDULE_DELETED', entityType: 'ExamSchedule', entityId: schedule.id, severity: 'WARNING', request, before: schedule });
    return { ok: true };
  });

  // Correct answers for a mock stay hidden from a section until the teacher releases them.
  app.patch(`${opts.prefix}/:id/schedules/:sectionId/answers`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const { released } = validate(z.object({ released: z.boolean() }), request.body);
    const exam = await prisma.exam.findUnique({ where: { id: request.params.id } });
    assertTeacherOwnsExam(request.auth.user, exam);
    if (exam.kind !== 'MOCK') throw badRequest('Answers are released per section only for mocks');
    const where = { examId_sectionId: { examId: exam.id, sectionId: request.params.sectionId } };
    if (!await prisma.examSchedule.findUnique({ where })) throw notFound('Schedule not found');
    const schedule = await prisma.examSchedule.update({ where, data: { answersReleasedAt: released ? new Date() : null } });
    await audit({ actorId: request.auth.user.id, action: released ? 'MOCK_ANSWERS_RELEASED' : 'MOCK_ANSWERS_HIDDEN', entityType: 'ExamSchedule', entityId: schedule.id, request });
    return { schedule };
  });


}

