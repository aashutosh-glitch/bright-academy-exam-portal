import { invalidateStudentPaper } from './studentPaper.js';
import { prisma } from '../db/prisma.js';
import { requireAuth, requireTeacherOrAdmin } from '../middleware/auth.js';
import { forbidden, notFound } from '../utils/errors.js';
import { audit } from '../utils/audit.js';
import { autoSubmitExpiredAttempts, isTerminalAttempt } from './attemptService.js';
import { assertStudentCanAccessExam, assertTeacherOwnsExam } from '../utils/examAccess.js';

export async function registerReviewRoutes(app, opts={}) {
  app.get(`${opts.prefix}/exams/:examId/review`, { preHandler: requireAuth }, async (request) => {
    const student = request.auth.user.role === 'STUDENT';
    const exam = await prisma.exam.findUnique({
      where: { id: request.params.examId },
      select: {
        id: true, title: true, groupId: true, createdById: true, endAt: true,
        totalMarks: true, passMarks: true, timerEnabled: true, reviewEnabled: true
      }
    });
    if (!exam) throw notFound('Exam not found');
    if (student) {
      if (exam.reviewEnabled !== true) throw forbidden('Review is not enabled for this exam');
      await assertStudentCanAccessExam(request.auth.user.id, exam);
      if (exam.timerEnabled && exam.endAt > new Date()) throw forbidden('Review opens after the exam closes');
    } else {
      assertTeacherOwnsExam(request.auth.user, exam);
    }
    await autoSubmitExpiredAttempts({ examId: exam.id, userId: request.auth.user.id });

    const attemptWhere = { examId_userId: { examId: exam.id, userId: request.auth.user.id } };
    if (student) {
      const status = await prisma.examAttempt.findUnique({ where: attemptWhere, select: { status: true } });
      if (!status) throw notFound('Submission not found');
      if (status.status === 'VOIDED' || !isTerminalAttempt(status.status)) throw forbidden('Submit the exam before opening review');
    }

    const [questions, attempt] = await Promise.all([
      prisma.question.findMany({
        where: { examId: exam.id },
        orderBy: { sortOrder: 'asc' },
        select: {
          id: true, type: true, text: true, imageData: true, options: true, correctKeys: true,
          remark: true, remarkImageData: true, remarkVideoUrl: true, points: true, sortOrder: true
        }
      }),
      prisma.examAttempt.findUnique({ where: attemptWhere, include: { answers: true } })
    ]);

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
        questions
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
    invalidateStudentPaper(exam.id);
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
