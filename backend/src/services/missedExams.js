import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';

export function listMissedExams({ studentId, examId }) {
  const scope = studentId ? Prisma.sql`u.id = ${studentId}` : Prisma.sql`e.id = ${examId}`;
  return prisma.$queryRaw`
    SELECT e.id AS "examId", u.id AS "userId", u.name
    FROM "Exam" e JOIN "User" u ON u."createdAt" < e."endAt"
    WHERE ${scope} AND u.role = 'STUDENT' AND u.status = 'ACTIVE'
      AND e.status = 'PUBLISHED' AND e."timerEnabled" AND e."endAt" <= CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
      AND COALESCE(e."publishedAt", e."createdAt") < e."endAt"
      AND (e."groupId" IS NULL OR EXISTS (
        SELECT 1 FROM "GroupEnrollment" g WHERE g."groupId" = e."groupId"
          AND g."userId" = u.id AND g.status = 'ACTIVE' AND g."joinedAt" < e."endAt"
      ))
      AND EXISTS (SELECT 1 FROM "Question" q WHERE q."examId" = e.id)
      AND NOT EXISTS (SELECT 1 FROM "ExamAttempt" a WHERE a."examId" = e.id AND a."userId" = u.id)
    ORDER BY u.name, u.id
  `;
}
