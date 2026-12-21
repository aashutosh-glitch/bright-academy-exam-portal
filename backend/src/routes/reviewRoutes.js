import { prisma } from '../db/prisma.js';
import { requireAuth, requireTeacherOrAdmin } from '../middleware/auth.js';
import { forbidden, notFound } from '../utils/errors.js';
import { audit } from '../utils/audit.js';
import { autoSubmitExpiredAttempts, endOpenMockAttempts, isTerminalAttempt } from '../services/attemptService.js';
import { assertStudentCanAccessExam, assertTeacherOwnsExam } from '../utils/examAccess.js';

export async function registerReviewRoutes(app, opts={}) {
  app.get(`${opts.prefix}/exams/:examId/review`, { preHandler: requireAuth }, async (request) => {
    const student = request.auth.user.role === 'STUDENT';
    const exam = await prisma.exam.findUnique({
      where: { id: request.params.examId },
      include: { questions: { orderBy: { sortOrder: 'asc' } } }
    });
    if (!exam) throw notFound('Exam not found');
    if (student) {
      // A weekly test or mock runs per section: use the schedule the student sat under.
      const sat = exam.kind ? await prisma.examAttempt.findUnique({
        where: { examId_userId: { examId: exam.id, userId: request.auth.user.id } },
        select: { schedule: { select: { endAt: true, answersReleasedAt: true } } }
      }) : null;
      if (exam.kind === 'MOCK') {
        // Mocks are on demand, so only the teacher's release for this section shows correct answers.
        if (!sat?.schedule?.answersReleasedAt) throw forbidden('Correct answers for this mock have not been released yet');
        await assertStudentCanAccessExam(request.auth.user.id, exam);
      } else {
        if (exam.reviewEnabled !== true) throw forbidden('Review is not enabled for this exam');
        await assertStudentCanAccessExam(request.auth.user.id, exam);
        const closesAt = sat?.schedule?.endAt ?? exam.endAt;
        if (exam.timerEnabled && closesAt > new Date()) throw forbidden('Review opens after the exam closes');
        // Answers are never shown while anyone could still be sitting an open mock.
        if (!exam.timerEnabled) await endOpenMockAttempts(exam.id);
      }
    } else {
      assertTeacherOwnsExam(request.auth.user, exam);
    }
    await autoSubmitExpiredAttempts({ examId: exam.id, userId: request.auth.user.id });

    const attempt = await prisma.examAttempt.findUnique({
      where: { examId_userId: { examId: exam.id, userId: request.auth.user.id } },
      include: { answers: true }
    });
    if (student) {
      if (!attempt) throw notFound('Submission not found');
      if (!isTerminalAttempt(attempt.status)) throw forbidden('Submit the exam before opening review');
    }

    return {
      exam: {
        id: exam.id,
        title: exam.title,
        groupId: exam.groupId,
        subjectName: exam.subjectName,
        totalMarks: exam.totalMarks,
        passMarks: exam.passMarks,
        timerEnabled: exam.timerEnabled,
        reviewEnabled: exam.reviewEnabled,
        questions: exam.questions.map(q => ({
          id: q.id,
          type: q.type,
          text: q.text,
          imageData: q.imageData,
          options: q.options,
          correctKeys: q.correctKeys,
          remark: q.remark,
          remarkImageData: q.remarkImageData,
          remarkVideoUrl: q.remarkVideoUrl,
          points: q.points,
          sortOrder: q.sortOrder
        }))
      },
      attempt
    };
  });

  app.patch(`${opts.prefix}/exams/:examId/review-settings`, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const existing = await prisma.exam.findUnique({ where: { id: request.params.examId } });
    assertTeacherOwnsExam(request.auth.user, existing);
    const enabled = Boolean(request.body?.reviewEnabled);
    const exam = await prisma.exam.update({
      where: { id: request.params.examId },
      data: { reviewEnabled: enabled }
    });
    const endedAttempts = enabled && !exam.timerEnabled ? await endOpenMockAttempts(exam.id) : 0;
    await audit({
      actorId: request.auth.user.id,
      action: enabled ? 'REVIEW_ENABLED' : 'REVIEW_DISABLED',
      entityType: 'Exam',
      entityId: exam.id,
      request,
      after: { endedAttempts }
    });
    return { exam, endedAttempts };
  });
}
