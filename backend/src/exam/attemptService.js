import { randomUUID } from 'node:crypto';
import { prisma } from '../db/prisma.js';
import { AppError } from '../utils/errors.js';
import { gradeAttempt, createSubmissionHash } from './gradingService.js';

const TERMINAL_STATUSES = ['SUBMITTED', 'AUTO_SUBMITTED', 'EXPIRED', 'VOIDED'];
const ACTIVE_STATUSES = ['STARTED', 'IN_PROGRESS'];

export function enrollmentRevoked() {
  return new AppError(403, 'ENROLLMENT_REVOKED', 'Your access to this exam folder has been revoked.');
}

async function hasAttemptEnrollment(db, attempt) {
  const groupId = attempt.exam?.groupId;
  if (!groupId) return true;
  const enrollment = await db.groupEnrollment.findUnique({
    where: { groupId_userId: { groupId, userId: attempt.userId } },
    select: { status: true }
  });
  return enrollment?.status === 'ACTIVE';
}

export async function voidActiveAttempts(db, where) {
  await db.examAttempt.updateMany({
    where: { ...where, status: { in: ACTIVE_STATUSES } },
    data: { status: 'VOIDED', submittedAt: null, score: null, submissionHash: null }
  });
}

export async function assertAttemptEnrollment(attempt) {
  if (attempt.status === 'VOIDED') throw enrollmentRevoked();
  if (await hasAttemptEnrollment(prisma, attempt)) return;
  await voidActiveAttempts(prisma, { id: attempt.id });
  throw enrollmentRevoked();
}

export function isTerminalAttempt(status) {
  return TERMINAL_STATUSES.includes(status);
}

export function isActiveAttempt(status) {
  return ACTIVE_STATUSES.includes(status);
}

export async function createStartedAttempt(exam, userId, now, request) {
  const [attempt] = await prisma.$queryRaw`
    WITH started AS (
      INSERT INTO "ExamAttempt" ("id", "examId", "userId", "status", "serverEndAt", "lastHeartbeatAt", "updatedAt")
      SELECT ${randomUUID()}, ${exam.id}, ${userId}, 'IN_PROGRESS'::"AttemptStatus",
        ${exam.endAt}::timestamptz AT TIME ZONE 'UTC',
        ${now}::timestamptz AT TIME ZONE 'UTC', ${now}::timestamptz AT TIME ZONE 'UTC'
      WHERE (NOT ${exam.timerEnabled} OR ${exam.endAt}::timestamptz > clock_timestamp())
        AND (${exam.groupId ?? null}::text IS NULL OR EXISTS (
          SELECT 1 FROM "GroupEnrollment"
          WHERE "groupId" = ${exam.groupId ?? null} AND "userId" = ${userId} AND status = 'ACTIVE'
          FOR SHARE
        ))
      ON CONFLICT ("examId", "userId") DO NOTHING
      RETURNING "id", "status"::text AS "status", "serverEndAt"
    ), logged AS (
      INSERT INTO "AuditLog" ("id", "actorId", "action", "entityType", "entityId", "ipAddress", "userAgent")
      SELECT ${randomUUID()}, ${userId}, 'ATTEMPT_STARTED', 'ExamAttempt', "id",
        ${request.ip ?? null}, ${request.headers?.['user-agent'] ?? null}
      FROM started
      RETURNING "entityId"
    )
    SELECT started.* FROM started JOIN logged ON logged."entityId" = started."id"
  `;
  return attempt;
}

export async function finalizeAttempt(attemptId, status='SUBMITTED', now=new Date(), onFinalized) {
  return prisma.$transaction(tx => finalizeAttemptInTransaction(tx, attemptId, status, now, onFinalized));
}

export async function finalizeAttemptInTransaction(tx, attemptId, status, now, onFinalized) {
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
      exam: { select: { groupId: true, totalMarks: true, questions: { select: { id: true, type: true, correctKeys: true, options: true, points: true } } } }
    }
  });
  if (!attempt) return attempt;
  if (!await hasAttemptEnrollment(tx, attempt)) {
    return tx.examAttempt.update({
      where: { id: attempt.id },
      data: { status: 'VOIDED', submittedAt: null, score: null, submissionHash: null },
      include: { answers: true }
    });
  }

  const score = gradeAttempt(attempt.exam, attempt.answers);
  const submissionHash = createSubmissionHash({
    attempt: { ...attempt, submittedAt: now, score },
    answers: attempt.answers,
    score
  });
  const updated = await tx.examAttempt.update({
    where: { id: attemptId },
    data: { score, submissionHash }
  });
  await onFinalized?.(updated, tx);
  return { ...updated, answers: attempt.answers };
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
