import { prisma } from '../db/prisma.js';
import { gradeAttempt, createSubmissionHash } from './gradingService.js';

const TERMINAL_STATUSES = ['SUBMITTED', 'AUTO_SUBMITTED', 'EXPIRED', 'VOIDED'];
const ACTIVE_STATUSES = ['STARTED', 'IN_PROGRESS'];

export function isTerminalAttempt(status) {
  return TERMINAL_STATUSES.includes(status);
}

export function isActiveAttempt(status) {
  return ACTIVE_STATUSES.includes(status);
}

export async function finalizeAttempt(attemptId, status='SUBMITTED', now=new Date()) {
  return prisma.$transaction(async tx => {
    const claimed = await tx.examAttempt.updateMany({
      where: { id: attemptId, status: { in: ACTIVE_STATUSES } },
      data: { status, submittedAt: now, lastHeartbeatAt: now }
    });
    if (!claimed.count) {
      return tx.examAttempt.findUnique({ where: { id: attemptId }, include: { answers: true } });
    }

    const attempt = await tx.examAttempt.findUnique({
      where: { id: attemptId },
      include: {
        answers: true,
        exam: { include: { questions: true } }
      }
    });
    if (!attempt) return attempt;

    const score = gradeAttempt(attempt.exam, attempt.answers);
    const submissionHash = createSubmissionHash({
      attempt: { ...attempt, submittedAt: now, score },
      answers: attempt.answers,
      score
    });
    return tx.examAttempt.update({
      where: { id: attemptId },
      data: { score, submissionHash },
      include: { answers: true }
    });
  });
}

// Releasing answers on an untimed mock ends it: unfinished attempts are submitted with their saved answers.
export async function endOpenMockAttempts(examId, now=new Date()) {
  const active = await prisma.examAttempt.findMany({
    where: { examId, status: { in: ACTIVE_STATUSES } },
    select: { id: true }
  });
  for (const attempt of active) await finalizeAttempt(attempt.id, 'AUTO_SUBMITTED', now);
  return active.length;
}

export async function autoSubmitExpiredAttempts(where={}, now=new Date()) {
  const expired = await prisma.examAttempt.findMany({
    where: { AND: [where, {
      status: { in: ACTIVE_STATUSES },
      serverEndAt: { lte: now },
      exam: { is: { timerEnabled: true } }
    }] },
    select: { id: true }
  });

  const finalized = [];
  for (const attempt of expired) {
    finalized.push(await finalizeAttempt(attempt.id, 'AUTO_SUBMITTED', now));
  }
  return finalized.filter(Boolean);
}
