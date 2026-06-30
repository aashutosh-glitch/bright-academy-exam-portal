import { prisma } from '../db/prisma.js';
import { requireAuth, requireTeacherOrAdmin } from '../middleware/auth.js';
import { forbidden, notFound } from '../utils/errors.js';
import { audit } from '../utils/audit.js';

export async function registerReviewRoutes(app, opts={}) {
  app.get(`${opts.prefix}/exams/:examId/review`, { preHandler: requireAuth }, async (request) => {
    const exam = await prisma.exam.findUnique({
      where: { id: request.params.examId },
      include: { questions: { orderBy: { sortOrder: 'asc' } } }
    });
    if (!exam) throw notFound('Exam not found');
    if (!exam.reviewEnabled && request.auth.user.role === 'STUDENT') throw forbidden('Review is not enabled');

    const attempt = await prisma.examAttempt.findUnique({
      where: { examId_userId: { examId: exam.id, userId: request.auth.user.id } },
      include: { answers: true }
    });
    if (request.auth.user.role === 'STUDENT' && !attempt) throw notFound('Submission not found');

    return {
      exam: {
        id: exam.id,
        title: exam.title,
        subjectName: exam.subjectName,
        reviewEnabled: exam.reviewEnabled,
        questions: exam.questions.map(q => ({
          id: q.id,
          type: q.type,
          text: q.text,
          options: q.options,
          correctKeys: q.correctKeys,
          remark: q.remark,
          points: q.points
        }))
      },
      attempt
    };
  });

  app.patch(`${opts.prefix}/exams/:examId/review-settings`, { preHandler: requireTeacherOrAdmin() }, async (request) => {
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
