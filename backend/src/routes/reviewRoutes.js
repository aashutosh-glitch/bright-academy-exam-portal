import { prisma } from '../db/prisma.js';
import { requireAuth, requireTeacherOrAdmin } from '../middleware/auth.js';
import { forbidden, notFound } from '../utils/errors.js';
import { audit } from '../utils/audit.js';
import { autoSubmitExpiredAttempts, isTerminalAttempt } from '../services/attemptService.js';
import { assertStudentCanAccessExam, assertTeacherOwnsExam } from '../utils/examAccess.js';

export async function registerReviewRoutes(app, opts={}) {
  app.get(`${opts.prefix}/exams/:examId/review`, { preHandler: requireAuth }, async (request) => {
    await autoSubmitExpiredAttempts({ examId: request.params.examId, userId: request.auth.user.id });
    const exam = await prisma.exam.findUnique({
      where: { id: request.params.examId },
      include: { questions: { orderBy: { sortOrder: 'asc' } } }
    });
    if (!exam) throw notFound('Exam not found');
    if (request.auth.user.role !== 'STUDENT') assertTeacherOwnsExam(request.auth.user, exam);

    const attempt = await prisma.examAttempt.findUnique({
      where: { examId_userId: { examId: exam.id, userId: request.auth.user.id } },
      include: { answers: true }
    });
    if (request.auth.user.role === 'STUDENT') {
      if (exam.reviewEnabled !== true) throw forbidden('Review is not enabled for this exam');
      await assertStudentCanAccessExam(request.auth.user.id, exam);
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
    await audit({
      actorId: request.auth.user.id,
      action: enabled ? 'REVIEW_ENABLED' : 'REVIEW_DISABLED',
      entityType: 'Exam',
      entityId: exam.id,
      request
    });
    return { exam };
  });
}
