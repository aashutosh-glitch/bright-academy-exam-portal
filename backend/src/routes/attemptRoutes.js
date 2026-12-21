import { listMissedExams } from '../services/missedExams.js';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { z } from 'zod/v3';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { requireAuth, requireTeacherOrAdmin } from '../middleware/auth.js';
import { validate } from '../utils/validation.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import { audit } from '../utils/audit.js';
import { autoSubmitExpiredAttempts, finalizeAttempt, isTerminalAttempt } from '../services/attemptService.js';
import { awaitingMarking, createSubmissionHash, gradeAttempt, missedQuestionNumbers } from '../services/gradingService.js';
import { assertStudentCanAccessExam, assertTeacherOwnsExam } from '../utils/examAccess.js';
import { studentQuestionShape } from '../utils/studentQuestionShape.js';
import { lockedMocks, personalEndAt, scheduleIsOpen, studentSchedule, withSchedule } from '../utils/examSchedule.js';
import { questionPoints } from '../utils/questionPoints.js';

const answerSaveSchema = z.object({
  answers: z.array(z.object({
    questionId: z.string(),
    selected: z.array(z.string().max(8000)).max(100)
  })).min(1)
});

const markSchema = z.object({ marks: z.number().finite().min(0) });
const writtenQuestionsSelect = { where: { type: 'WRITTEN' }, select: { id: true, type: true } };
// Enough to grade each question again, without images.
const gradingQuestionsSelect = { orderBy: { sortOrder: 'asc' }, select: { id: true, type: true, options: true, correctKeys: true, points: true } };

function assertStudent(request) {
  if (request.auth.user.role !== 'STUDENT') throw forbidden('Only students can use exam attempts');
}

function validateAttemptAnswers(questions, answers) {
  const questionById = new Map(questions.map(question => [question.id, question]));
  for (const answer of answers) {
    const question = questionById.get(answer.questionId);
    if (!question) throw badRequest('Question does not belong to this attempt');

    const uniqueSelected = new Set(answer.selected);
    if (uniqueSelected.size !== answer.selected.length) throw badRequest('Duplicate option selected');
    if (question.type === 'WRITTEN') {
      if (answer.selected.length > 1) throw badRequest('Written-answer questions accept one response');
      continue;
    }

    if (question.type === 'NUMERIC') {
      if (answer.selected.length > 1) throw badRequest('Numeric questions accept one response');
      if (answer.selected[0] && Number.isNaN(Number(answer.selected[0]))) throw badRequest('Numeric response must be a number');
      continue;
    }

    if (question.type === 'MATRIX') {
      const rows = Array.isArray(question.options?.rows) ? question.options.rows : [];
      const columns = Array.isArray(question.options?.columns) ? question.options.columns : [];
      const valid = new Set();
      rows.forEach(row => columns.forEach(column => valid.add(`${row.id}:${column.id}`)));
      const invalid = answer.selected.filter(key => !valid.has(key));
      if (invalid.length) throw badRequest(`Matrix response not found: ${invalid.join(', ')}`);
      continue;
    }

    if (question.type === 'SCENARIO') {
      const parts = Array.isArray(question.options?.parts) ? question.options.parts : [];
      const byId = new Map(parts.map(part => [part.id, part]));
      const seen = new Set();
      answer.selected.forEach(value => {
        const [partId, ...rest] = String(value).split(':');
        const part = byId.get(partId);
        if (!part || seen.has(partId)) throw badRequest('Invalid or duplicate scenario response part');
        seen.add(partId);
        if (['SINGLE', 'MULTI'].includes(part.responseType)) {
          const keys = rest.join(':').split(',');
          if ((part.responseType === 'SINGLE' && keys.length !== 1) || new Set(keys).size !== keys.length
            || keys.some(key => !/^(0|[1-9]\d*)$/.test(key) || Number(key) >= part.choices.length)) throw badRequest('Invalid scenario choice');
        }
      });
      continue;
    }

    if (question.type === 'TABLE') {
      const cells = (question.options?.__contentTables || []).flatMap(table => (table.answerCells || []).map(cell => ({ ...cell, tableId: table.id })));
      const cellMap = new Map(cells.map(cell => [`tc:${cell.tableId}:${cell.row}:${cell.column}`, cell]));
      const answeredCells = new Set();
      answer.selected.forEach(value => {
        const [prefix, tableId, row, column, ...rest] = String(value).split(':');
        const key = `${prefix}:${tableId}:${row}:${column}`;
        const cell = cellMap.get(key);
        const response = rest.join(':');
        if (prefix !== 'tc' || !cell || !response) throw badRequest('Table answer cell not found');
        if (answeredCells.has(key)) throw badRequest('Table answer cell was submitted more than once');
        answeredCells.add(key);
        if (cell.type === 'select' && !cell.choices?.includes(response)) throw badRequest('Table dropdown answer is invalid');
        if (cell.type === 'number' && !Number.isFinite(Number(response))) throw badRequest('Table response must be a number');
      });
      continue;
    }

    if ((question.type === 'SINGLE' || question.type === 'TRUE_FALSE') && answer.selected.length > 1) {
      throw badRequest('Single-answer questions accept only one option');
    }

    const optionKeys = new Set(Object.keys(question.options || {}).filter(key => !key.startsWith('__')));
    const invalidKeys = answer.selected.filter(key => !optionKeys.has(key));
    if (invalidKeys.length) throw badRequest(`Selected option not found: ${invalidKeys.join(', ')}`);
  }
}

function attemptResultShape(attempt) {
  // Results show the section's own dates, so review opens when that section's window closes.
  const exam = withSchedule(attempt.exam, attempt.schedule);
  return {
    id: attempt.id,
    examId: attempt.examId,
    status: attempt.status,
    startedAt: attempt.startedAt,
    serverEndAt: attempt.serverEndAt,
    submittedAt: attempt.submittedAt,
    score: attempt.score,
    submissionHash: attempt.submissionHash,
    violationCount: attempt.violationCount,
    answers: attempt.answers,
    markingPending: awaitingMarking(attempt.exam.questions || [], attempt.answers || []),
    // A mock shows which questions missed marks straight away; the correct answers wait for release.
    ...(attempt.exam.kind === 'MOCK' && isTerminalAttempt(attempt.status)
      ? { wrongQuestions: missedQuestionNumbers(attempt.exam.questions || [], attempt.answers || []) } : {}),
    exam: {
      id: attempt.exam.id,
      title: attempt.exam.title,
      groupId: attempt.exam.groupId,
      subjectName: attempt.exam.subjectName,
      kind: attempt.exam.kind,
      durationMinutes: exam.durationMinutes,
      totalMarks: attempt.exam.totalMarks,
      passMarks: attempt.exam.passMarks,
      timerEnabled: attempt.exam.timerEnabled,
      startAt: exam.startAt,
      endAt: exam.endAt,
      reviewEnabled: attempt.exam.reviewEnabled,
      mockNumber: exam.mockNumber ?? null,
      answersReleased: exam.answersReleased ?? false,
      questionCount: attempt.exam._count.questions
    }
  };
}

function staffAttemptSummaryShape(attempt) {
  return {
    id: attempt.id,
    examId: attempt.examId,
    userId: attempt.userId,
    status: attempt.status,
    startedAt: attempt.startedAt,
    serverEndAt: attempt.serverEndAt,
    submittedAt: attempt.submittedAt,
    score: attempt.score,
    submissionHash: attempt.submissionHash,
    violationCount: attempt.violationCount,
    lastHeartbeatAt: attempt.lastHeartbeatAt,
    markingPending: awaitingMarking(attempt.exam.questions || [], attempt.answers || []),
    sectionName: attempt.schedule?.section?.name || null,
    user: attempt.user,
    exam: {
      id: attempt.exam.id,
      title: attempt.exam.title,
      groupId: attempt.exam.groupId,
      subjectName: attempt.exam.subjectName,
      durationMinutes: attempt.exam.durationMinutes,
      totalMarks: attempt.exam.totalMarks,
      passMarks: attempt.exam.passMarks,
      timerEnabled: attempt.exam.timerEnabled,
      reviewEnabled: attempt.exam.reviewEnabled,
      questionCount: attempt.exam._count?.questions ?? attempt.exam.questions?.length ?? 0
    }
  };
}

function staffAttemptDetailShape(attempt) {
  const summary = staffAttemptSummaryShape(attempt);
  return {
    ...summary,
    answers: attempt.answers,
    proctorEvents: attempt.proctorEvents,
    exam: {
      ...summary.exam,
      questions: attempt.exam.questions.map(question => ({
        id: question.id,
        type: question.type,
        text: question.text,
        imageData: question.imageData,
        options: question.options,
        correctKeys: question.correctKeys,
        remark: question.remark,
        remarkImageData: question.remarkImageData,
        remarkVideoUrl: question.remarkVideoUrl,
        points: questionPoints(question),
        sortOrder: question.sortOrder
      }))
    }
  };
}

export async function registerAttemptRoutes(app, opts={}) {
  const attemptWriteRateLimit = { max: env.answerSaveRateLimitPerMinute, timeWindow: '1 minute' };

  app.get(`${opts.prefix}/attempts/mine`, { preHandler: requireAuth }, async (request) => {
    assertStudent(request);
    await autoSubmitExpiredAttempts({ userId: request.auth.user.id });
    const attempts = await prisma.examAttempt.findMany({
      where: { userId: request.auth.user.id },
      include: {
        answers: true,
        schedule: true,
        exam: { include: { questions: gradingQuestionsSelect, _count: { select: { questions: true } } } }
      },
      orderBy: { updatedAt: 'desc' }
    });
    return { attempts: attempts.map(attemptResultShape) };
  });

  app.get(`${opts.prefix}/exams/:examId/attempts`, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const exam = await prisma.exam.findUnique({ where: { id: request.params.examId } });
    if (!exam) throw notFound('Exam not found');
    assertTeacherOwnsExam(request.auth.user, exam);
    await autoSubmitExpiredAttempts({ examId: exam.id });
    const attempts = await prisma.examAttempt.findMany({
      where: { examId: exam.id, status: { in: ['SUBMITTED', 'AUTO_SUBMITTED'] } },
      include: {
        user: { select: { id: true, name: true, email: true } },
        answers: { select: { questionId: true, selected: true, marksAwarded: true } },
        schedule: { select: { section: { select: { name: true } } } },
        exam: { select: { id: true, title: true, groupId: true, subjectName: true, durationMinutes: true, totalMarks: true, passMarks: true, timerEnabled: true, reviewEnabled: true, questions: writtenQuestionsSelect, _count: { select: { questions: true } } } }
      },
      orderBy: [{ submittedAt: 'desc' }, { updatedAt: 'desc' }]
    });
    const missedStudents = await listMissedExams({ examId: exam.id });
    return { attempts: attempts.map(staffAttemptSummaryShape), missedStudents };
  });

  app.get(`${opts.prefix}/exams/:examId/attempts/:attemptId`, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const exam = await prisma.exam.findUnique({ where: { id: request.params.examId } });
    if (!exam) throw notFound('Exam not found');
    assertTeacherOwnsExam(request.auth.user, exam);
    const attempt = await prisma.examAttempt.findFirst({
      where: { id: request.params.attemptId, examId: exam.id, status: { in: ['SUBMITTED', 'AUTO_SUBMITTED'] } },
      include: {
        user: { select: { id: true, name: true, email: true } },
        answers: true,
        schedule: { select: { section: { select: { name: true } } } },
        proctorEvents: { orderBy: { createdAt: 'desc' } },
        exam: { include: { questions: { orderBy: { sortOrder: 'asc' } }, _count: { select: { questions: true } } } }
      }
    });
    if (!attempt) throw notFound('Submission not found');
    return { attempt: staffAttemptDetailShape(attempt) };
  });

  app.patch(`${opts.prefix}/exams/:examId/attempts/:attemptId/questions/:questionId/marks`, {
    preHandler: requireTeacherOrAdmin(),
    config: { rateLimit: { max: env.adminWriteRateLimitPerMinute, timeWindow: '1 minute' } }
  }, async (request) => {
    const { marks } = validate(markSchema, request.body);
    const { examId, attemptId, questionId } = request.params;
    const exam = await prisma.exam.findUnique({ where: { id: examId } });
    assertTeacherOwnsExam(request.auth.user, exam);
    const question = await prisma.question.findFirst({ where: { id: questionId, examId: exam.id } });
    if (!question || question.type !== 'WRITTEN') throw badRequest('Only written-answer questions are marked by hand');
    const maxMarks = questionPoints(question);
    if (marks > maxMarks) throw badRequest(`Marks cannot be more than ${maxMarks}`);

    const result = await prisma.$transaction(async tx => {
      // Lock the attempt so two teachers marking at once cannot overwrite each other's total.
      const locked = await tx.$queryRaw`SELECT id FROM "ExamAttempt" WHERE id = ${attemptId} AND "examId" = ${exam.id} AND status IN ('SUBMITTED', 'AUTO_SUBMITTED') FOR UPDATE`;
      if (!locked.length) throw notFound('Submission not found');
      const saved = await tx.attemptAnswer.updateMany({
        where: { attemptId, questionId, NOT: { selected: { isEmpty: true } } },
        data: { marksAwarded: marks }
      });
      if (!saved.count) throw badRequest('The student did not write an answer to this question');
      const attempt = await tx.examAttempt.findUnique({ where: { id: attemptId }, include: { answers: true } });
      const questions = await tx.question.findMany({ where: { examId: exam.id } });
      const score = gradeAttempt({ ...exam, questions }, attempt.answers);
      const submissionHash = createSubmissionHash({ attempt: { ...attempt, score }, answers: attempt.answers, score });
      await tx.examAttempt.update({ where: { id: attemptId }, data: { score, submissionHash } });
      return { previousScore: attempt.score, score, markingPending: awaitingMarking(questions, attempt.answers) };
    });

    await audit({
      actorId: request.auth.user.id, action: 'ATTEMPT_MARKED', entityType: 'ExamAttempt', entityId: attemptId, request,
      before: { score: result.previousScore }, after: { questionId, marks, score: result.score }
    });
    return { attempt: { id: attemptId, score: result.score, markingPending: result.markingPending } };
  });

  app.post(`${opts.prefix}/exams/:examId/start`, { preHandler: requireAuth, config: { rateLimit: attemptWriteRateLimit } }, async (request) => {
    assertStudent(request);
    const now = new Date();
    const exam = await prisma.exam.findUnique({
      where: { id: request.params.examId },
      include: { questions: { orderBy: { sortOrder: 'asc' } } }
    });
    if (!exam || exam.status !== 'PUBLISHED') throw notFound('Exam not found');
    await assertStudentCanAccessExam(request.auth.user.id, exam);
    const schedule = exam.kind ? await studentSchedule(request.auth.user.id, exam.id) : null;
    if (exam.kind && !schedule) throw forbidden('This paper is not scheduled for your section');
    const opensAt = schedule?.startAt ?? exam.startAt;
    const closesAt = schedule ? schedule.endAt : exam.endAt;
    const open = schedule ? scheduleIsOpen(schedule, now) : now >= opensAt && now < closesAt;
    if (exam.timerEnabled && !open) throw forbidden('Exam is not open');
    if (!exam.timerEnabled && exam.reviewEnabled) throw forbidden('This mock has closed because its answers have been released');
    if (!exam.questions.length) throw badRequest('Exam has no questions');

    const serverEndAt = schedule ? personalEndAt(schedule, now) : exam.endAt;

    const existingAttempt = await prisma.examAttempt.findUnique({
      where: { examId_userId: { examId: exam.id, userId: request.auth.user.id } },
      include: { answers: true }
    });
    if (existingAttempt && exam.timerEnabled && existingAttempt.serverEndAt <= now && !isTerminalAttempt(existingAttempt.status)) {
      await finalizeAttempt(existingAttempt.id, 'AUTO_SUBMITTED', now);
      throw forbidden('Attempt time has expired and was auto-submitted');
    }
    if (existingAttempt && isTerminalAttempt(existingAttempt.status)) {
      throw forbidden('Attempt is already submitted');
    }
    // Mocks unlock in order; a student already sitting this one may always come back to it.
    if (!existingAttempt && schedule?.mockNumber) {
      const locks = await lockedMocks(request.auth.user.id, schedule.sectionId,
        [{ id: exam.id, kind: exam.kind, subjectName: exam.subjectName, mockNumber: schedule.mockNumber }]);
      if (locks.has(exam.id)) throw forbidden(`Finish Mock ${locks.get(exam.id)} first`);
    }

    const attempt = existingAttempt
      ? await prisma.examAttempt.update({
        where: {
          id: existingAttempt.id,
          status: { in: ['STARTED', 'IN_PROGRESS'] },
          ...(exam.timerEnabled ? { serverEndAt: { gt: new Date() } } : {})
        },
        data: { status: 'IN_PROGRESS', lastHeartbeatAt: now },
        include: { answers: true }
      }).catch(error => {
        if (error.code === 'P2025') throw forbidden('Attempt is locked');
        throw error;
      })
      : await prisma.examAttempt.create({
        data: {
        examId: exam.id,
        userId: request.auth.user.id,
        scheduleId: schedule?.id ?? null,
        status: 'IN_PROGRESS',
        serverEndAt,
        lastHeartbeatAt: now
      },
        include: { answers: true }
      });
    await audit({ actorId: request.auth.user.id, action: 'ATTEMPT_STARTED', entityType: 'ExamAttempt', entityId: attempt.id, request });

    return {
      attempt: {
        id: attempt.id,
        examId: exam.id,
        serverEndAt: attempt.serverEndAt,
        status: attempt.status,
        answers: attempt.answers
      },
      exam: {
        id: exam.id,
        title: exam.title,
        groupId: exam.groupId,
        subjectName: exam.subjectName,
        durationMinutes: exam.durationMinutes,
        totalMarks: exam.totalMarks,
        passMarks: exam.passMarks,
        timerEnabled: exam.timerEnabled,
        kind: exam.kind,
        ...(schedule ? { durationMinutes: schedule.durationMinutes } : {}),
        startAt: opensAt,
        endAt: closesAt,
        reviewEnabled: exam.reviewEnabled,
        questions: exam.questions.map(studentQuestionShape)
      }
    };
  });

  app.patch(`${opts.prefix}/attempts/:attemptId/answers`, { preHandler: requireAuth, config: { rateLimit: attemptWriteRateLimit } }, async (request) => {
    assertStudent(request);
    const body = validate(answerSaveSchema, request.body);
    const attempt = await prisma.examAttempt.findUnique({
      where: { id: request.params.attemptId },
      include: { exam: { select: {
        timerEnabled: true,
        reviewEnabled: true,
        questions: {
          where: { id: { in: body.answers.map(answer => answer.questionId) } },
          select: { id: true, type: true, options: true }
        }
      } } }
    });
    if (!attempt || attempt.userId !== request.auth.user.id) throw notFound('Attempt not found');
    if (!['STARTED', 'IN_PROGRESS'].includes(attempt.status)) throw forbidden('Attempt is locked');
    const now = new Date();
    if (attempt.exam.timerEnabled && attempt.serverEndAt <= now) {
      await finalizeAttempt(attempt.id, 'AUTO_SUBMITTED', now);
      throw forbidden('Attempt time has expired and was auto-submitted');
    }
    if (!attempt.exam.timerEnabled && attempt.exam.reviewEnabled) {
      await finalizeAttempt(attempt.id, 'AUTO_SUBMITTED', now);
      throw forbidden('This mock has closed because its answers have been released. Your saved answers were submitted.');
    }

    validateAttemptAnswers(attempt.exam.questions, body.answers);
    await prisma.$transaction(async tx => {
      const claimed = await tx.examAttempt.updateMany({
        where: {
          id: attempt.id,
          userId: request.auth.user.id,
          status: 'IN_PROGRESS',
          ...(attempt.exam.timerEnabled ? { serverEndAt: { gt: new Date() } } : {})
        },
        data: { lastHeartbeatAt: now }
      });
      if (!claimed.count) throw forbidden('Attempt is locked');
      // One statement instead of one upsert per answer: autosave runs for every student, every few seconds.
      const rows = body.answers.map(answer =>
        Prisma.sql`(${randomUUID()}, ${attempt.id}, ${answer.questionId}, ${answer.selected}::text[], ${now})`);
      await tx.$executeRaw`
        INSERT INTO "AttemptAnswer" ("id", "attemptId", "questionId", "selected", "savedAt")
        VALUES ${Prisma.join(rows)}
        ON CONFLICT ("attemptId", "questionId")
        DO UPDATE SET "selected" = EXCLUDED."selected", "savedAt" = EXCLUDED."savedAt"
      `;
    });
    return { ok: true, savedAt: now.toISOString() };
  });

  app.post(`${opts.prefix}/attempts/:attemptId/submit`, { preHandler: requireAuth, config: { rateLimit: attemptWriteRateLimit } }, async (request) => {
    assertStudent(request);
    const attempt = await prisma.examAttempt.findUnique({
      where: { id: request.params.attemptId },
      include: { exam: { select: { timerEnabled: true, kind: true } } }
    });
    if (!attempt || attempt.userId !== request.auth.user.id) throw notFound('Attempt not found');
    const now = new Date();
    const status = attempt.exam.timerEnabled && now >= attempt.serverEndAt ? 'AUTO_SUBMITTED' : 'SUBMITTED';
    const updated = await finalizeAttempt(attempt.id, status, now);

    if (!isTerminalAttempt(attempt.status)) {
      await audit({ actorId: request.auth.user.id, action: status, entityType: 'ExamAttempt', entityId: attempt.id, request });
    }
    const questions = await prisma.question.findMany({ where: { examId: attempt.examId }, ...gradingQuestionsSelect });
    const answers = updated?.answers || [];
    return { attempt: {
      ...updated,
      markingPending: awaitingMarking(questions, answers),
      ...(attempt.exam.kind === 'MOCK' ? { wrongQuestions: missedQuestionNumbers(questions, answers) } : {})
    } };
  });

}
