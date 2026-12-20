import { listMissedExams } from './missedExams.js';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { answerSaveSchema, validateAttemptAnswers } from './answerValidation.js';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { requireAuth, requireTeacherOrAdmin } from '../middleware/auth.js';
import { validate } from '../utils/validation.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import { audit } from '../utils/audit.js';
import { assertAttemptEnrollment, enrollmentRevoked, autoSubmitExpiredAttempts, createStartedAttempt, finalizeAttempt, isTerminalAttempt } from './attemptService.js';
import { assertStudentCanAccessExam, assertTeacherOwnsExam, studentExamAccessWhere } from '../utils/examAccess.js';
import { loadStudentPaper } from './studentPaper.js';
import { questionPoints } from '../utils/questionPoints.js';

function assertStudent(request) {
  if (request.auth.user.role !== 'STUDENT') throw forbidden('Only students can use exam attempts');
}

function attemptResultShape(attempt) {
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
    exam: {
      id: attempt.exam.id,
      title: attempt.exam.title,
      groupId: attempt.exam.groupId,
      subjectName: attempt.exam.subjectName,
      durationMinutes: attempt.exam.durationMinutes,
      totalMarks: attempt.exam.totalMarks,
      passMarks: attempt.exam.passMarks,
      timerEnabled: attempt.exam.timerEnabled,
      startAt: attempt.exam.startAt,
      endAt: attempt.exam.endAt,
      reviewEnabled: attempt.exam.reviewEnabled,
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
        exam: { include: { _count: { select: { questions: true } } } }
      },
      orderBy: { updatedAt: 'desc' }
    });
    return { attempts: attempts.map(attemptResultShape) };
  });

  app.get(`${opts.prefix}/students/:studentId/exam-results`, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const studentId = request.params.studentId;
    const actor = request.auth.user;
    const createdById = actor.role === 'TEACHER' ? actor.id : undefined;
    const examScope = { ...studentExamAccessWhere(studentId), ...(createdById ? { createdById } : {}) };
    const student = await prisma.user.findFirst({
      where: { id: studentId, role: 'STUDENT' },
      select: { id: true }
    });
    if (!student) throw notFound('Student not found');
    const where = { userId: studentId, exam: examScope };
    await autoSubmitExpiredAttempts(where);
    const examFields = { id: true, title: true, subjectName: true, totalMarks: true, passMarks: true, endAt: true };
    const [attempts, missed] = await Promise.all([
      prisma.examAttempt.findMany({
        where,
        select: { id: true, status: true, score: true, submittedAt: true, violationCount: true, submissionHash: true, exam: { select: examFields } }
      }),
      listMissedExams({ studentId, createdById })
    ]);
    const missedExams = missed.length ? await prisma.exam.findMany({
      where: { ...examScope, id: { in: missed.map(item => item.examId) } },
      select: examFields
    }) : [];
    return { results: [...attempts, ...missedExams.map(exam => ({ exam, status: 'MISSED' }))]
      .sort((a, b) => new Date(b.submittedAt || b.exam.endAt) - new Date(a.submittedAt || a.exam.endAt)) };
  });

  app.get(`${opts.prefix}/exams/:examId/attempts`, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const exam = await prisma.exam.findUnique({ where: { id: request.params.examId } });
    if (!exam) throw notFound('Exam not found');
    assertTeacherOwnsExam(request.auth.user, exam);
    await autoSubmitExpiredAttempts({ examId: exam.id });
    const includeAnswers = request.query?.includeAnswers === 'true';
    const attempts = await prisma.examAttempt.findMany({
      where: {
        examId: exam.id,
        status: { in: ['SUBMITTED', 'AUTO_SUBMITTED'] },
        ...(exam.groupId ? { user: { groupEnrollments: { some: { groupId: exam.groupId, status: 'ACTIVE' } } } } : {})
      },
      include: {
        ...(includeAnswers ? { answers: { select: { questionId: true, selected: true } } } : {}),
        user: { select: { id: true, name: true, email: true, studentProfile: { select: { rollNumber: true, className: true } } } },
        exam: { select: { id: true, title: true, groupId: true, subjectName: true, durationMinutes: true, totalMarks: true, passMarks: true, timerEnabled: true, reviewEnabled: true, _count: { select: { questions: true } } } }
      },
      orderBy: [{ submittedAt: 'desc' }, { updatedAt: 'desc' }]
    });
    const missedStudents = await listMissedExams({ examId: exam.id });
    return { attempts: attempts.map(attempt => ({ ...staffAttemptSummaryShape(attempt), ...(includeAnswers ? { answers: attempt.answers } : {}) })), missedStudents };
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
        proctorEvents: { orderBy: { createdAt: 'desc' } },
        exam: { include: { questions: { orderBy: { sortOrder: 'asc' } }, _count: { select: { questions: true } } } }
      }
    });
    if (!attempt) throw notFound('Submission not found');
    return { attempt: staffAttemptDetailShape(attempt) };
  });

  app.post(`${opts.prefix}/exams/:examId/start`, {
    preHandler: requireAuth,
    config: { rateLimit: attemptWriteRateLimit, loadSessionProfile: false }
  }, async (request, reply) => {
    assertStudent(request);
    const now = new Date();
    const exam = await prisma.exam.findUnique({
      where: { id: request.params.examId },
      select: {
        id: true, title: true, groupId: true, subjectName: true, durationMinutes: true,
        totalMarks: true, passMarks: true, timerEnabled: true, startAt: true, endAt: true,
        reviewEnabled: true, status: true, visibleAt: true
      }
    });
    if (!exam || exam.status !== 'PUBLISHED' || (exam.visibleAt && exam.visibleAt > now)) throw notFound('Exam not found');
    await assertStudentCanAccessExam(request.auth.user.id, exam);
    if (exam.timerEnabled && (now < exam.startAt || now >= exam.endAt)) throw forbidden('Exam is not open');
    const paper = await loadStudentPaper(exam);
    if (!paper.questionCount) throw badRequest('Exam has no questions');

    const serverEndAt = exam.endAt;
    const userId = request.auth.user.id;

    const findAttempt = () => prisma.examAttempt.findUnique({
      where: { examId_userId: { examId: exam.id, userId } },
      select: { id: true, status: true, serverEndAt: true }
    });
    const resume = async existing => {
      const resumedAt = new Date();
      if (existing.status === 'VOIDED') throw enrollmentRevoked();
      if (isTerminalAttempt(existing.status)) throw forbidden('Attempt is already submitted');
      if (exam.timerEnabled && existing.serverEndAt <= resumedAt) {
        await finalizeAttempt(existing.id, 'AUTO_SUBMITTED', resumedAt);
        throw forbidden('Attempt time has expired and was auto-submitted');
      }
      return prisma.examAttempt.update({
        where: {
          id: existing.id,
          status: { in: ['STARTED', 'IN_PROGRESS'] },
          ...(exam.timerEnabled ? { serverEndAt: { gt: new Date() } } : {})
        },
        data: { status: 'IN_PROGRESS', lastHeartbeatAt: resumedAt },
        include: { answers: true }
      }).catch(error => {
        if (error.code === 'P2025') throw forbidden('Attempt is locked');
        throw error;
      });
    };
    const canStart = !exam.timerEnabled || serverEndAt > new Date();
    let attempt = canStart ? await createStartedAttempt(exam, userId, now, request) : null;
    if (!attempt) {
      const existing = await findAttempt();
      if (!existing) {
        await assertStudentCanAccessExam(userId, exam);
        throw forbidden('Exam is not open');
      }
      attempt = await resume(existing);
      await audit({ actorId: userId, action: 'ATTEMPT_STARTED', entityType: 'ExamAttempt', entityId: attempt.id, request });
    }

    const attemptJson = JSON.stringify({
      id: attempt.id,
      examId: exam.id,
      serverEndAt: attempt.serverEndAt,
      status: attempt.status,
      answers: attempt.answers ?? []
    });
    return reply.type('application/json; charset=utf-8').send(Buffer.concat([
      Buffer.from(`{"attempt":${attemptJson}`), paper.responseTail
    ]));
  });

  app.patch(`${opts.prefix}/attempts/:attemptId/answers`, { preHandler: requireAuth, config: { rateLimit: attemptWriteRateLimit } }, async (request) => {
    assertStudent(request);
    const now = new Date();
    const body = validate(answerSaveSchema, request.body);
    const attempt = await prisma.examAttempt.findUnique({
      where: { id: request.params.attemptId },
      include: { exam: { select: {
        timerEnabled: true, groupId: true,
        questions: {
          where: { id: { in: body.answers.map(answer => answer.questionId) } },
          select: { id: true, type: true, options: true }
        }
      } } }
    });
    if (!attempt || attempt.userId !== request.auth.user.id) throw notFound('Attempt not found');
    await assertAttemptEnrollment(attempt);
    if (!['STARTED', 'IN_PROGRESS'].includes(attempt.status)) throw forbidden('Attempt is locked');
    const checkedAt = new Date();
    if (attempt.exam.timerEnabled && attempt.serverEndAt <= checkedAt) {
      await finalizeAttempt(attempt.id, 'AUTO_SUBMITTED', checkedAt);
      throw forbidden('Attempt time has expired and was auto-submitted');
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
      if (!claimed.count) {
        const current = await tx.examAttempt.findUnique({ where: { id: attempt.id }, select: { status: true } });
        if (current?.status === 'VOIDED') throw enrollmentRevoked();
        throw forbidden('Attempt is locked');
      }
      // One statement instead of one upsert per answer: autosave runs for every student, every few seconds.
      const rows = body.answers.map(answer =>
        Prisma.sql`(${randomUUID()}, ${attempt.id}, ${answer.questionId}, ${answer.selected}::text[], ${now}::timestamptz AT TIME ZONE 'UTC')`);
      // A legacy timezone-shifted save must not block current answers.
      await tx.$executeRaw`
        INSERT INTO "AttemptAnswer" ("id", "attemptId", "questionId", "selected", "savedAt")
        VALUES ${Prisma.join(rows)}
        ON CONFLICT ("attemptId", "questionId")
        DO UPDATE SET "selected" = EXCLUDED."selected", "savedAt" = EXCLUDED."savedAt"
        WHERE "AttemptAnswer"."savedAt" <= EXCLUDED."savedAt"
          OR "AttemptAnswer"."savedAt" > (clock_timestamp() AT TIME ZONE 'UTC') + INTERVAL '1 minute'
      `;
    });
    return { ok: true, savedAt: now.toISOString() };
  });

  app.post(`${opts.prefix}/attempts/:attemptId/submit`, { preHandler: requireAuth, config: { rateLimit: attemptWriteRateLimit } }, async (request) => {
    assertStudent(request);
    const attempt = await prisma.examAttempt.findUnique({
      where: { id: request.params.attemptId },
      include: { exam: { select: { timerEnabled: true, groupId: true } } }
    });
    if (!attempt || attempt.userId !== request.auth.user.id) throw notFound('Attempt not found');
    await assertAttemptEnrollment(attempt);
    const now = new Date();
    const status = attempt.exam.timerEnabled && now >= attempt.serverEndAt ? 'AUTO_SUBMITTED' : 'SUBMITTED';
    const updated = await finalizeAttempt(attempt.id, status, now, (finalized, tx) => audit({
      actorId: request.auth.user.id, action: finalized.status, entityType: 'ExamAttempt', entityId: finalized.id, request
    }, tx));
    if (updated?.status === 'VOIDED') throw enrollmentRevoked();
    return { attempt: updated };
  });

}
