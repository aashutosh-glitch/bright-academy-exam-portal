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
  const attempt = await prisma.examAttempt.findUnique({
    where: { id: attemptId },
    include: {
      answers: true,
      exam: { include: { questions: true } }
    }
  });
  if (!attempt) return null;
  if (isTerminalAttempt(attempt.status)) return attempt;

  const score = gradeAttempt(attempt.exam, attempt.answers);
  const submitted = { ...attempt, submittedAt: now, score };
  const submissionHash = createSubmissionHash({ attempt: submitted, answers: attempt.answers, score });

  await prisma.examAttempt.updateMany({
    where: { id: attempt.id, status: { in: ACTIVE_STATUSES } },
    data: { status, submittedAt: now, score, submissionHash, lastHeartbeatAt: now }
  });

  return prisma.examAttempt.findUnique({
    where: { id: attempt.id },
    include: { answers: true }
  });
}

export async function autoSubmitExpiredAttempts(where={}, now=new Date()) {
  const expired = await prisma.examAttempt.findMany({
    where: {
      ...where,
      status: { in: ACTIVE_STATUSES },
      serverEndAt: { lte: now },
      exam: { is: { timerEnabled: true } }
    },
    select: { id: true }
  });

  const finalized = [];
  for (const attempt of expired) {
    finalized.push(await finalizeAttempt(attempt.id, 'AUTO_SUBMITTED', now));
  }
  return finalized.filter(Boolean);
}
