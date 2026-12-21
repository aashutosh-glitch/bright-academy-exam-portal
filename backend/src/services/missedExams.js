import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';

export async function listMissedExams({ studentId, examId }) {
  const scope = studentId ? Prisma.sql`u.id = ${studentId}` : Prisma.sql`e.id = ${examId}`;
  // Old-style papers: their own dates.
  const legacy = await prisma.$queryRaw`
    SELECT e.id AS "examId", u.id AS "userId", u.name
    FROM "Exam" e JOIN "User" u ON u."createdAt" < e."endAt"
    WHERE ${scope} AND u.role = 'STUDENT' AND u.status = 'ACTIVE'
      AND e.kind IS NULL
      AND e.status = 'PUBLISHED' AND e."timerEnabled" AND e."endAt" <= CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
      AND COALESCE(e."publishedAt", e."createdAt") < e."endAt"
      AND (e."groupId" IS NULL OR EXISTS (
        SELECT 1 FROM "GroupEnrollment" g WHERE g."groupId" = e."groupId"
          AND g."userId" = u.id AND g.status = 'ACTIVE' AND g."joinedAt" < e."endAt"
      ))
      AND EXISTS (SELECT 1 FROM "Question" q WHERE q."examId" = e.id)
      AND NOT EXISTS (SELECT 1 FROM "ExamAttempt" a WHERE a."examId" = e.id AND a."userId" = u.id)
  `;
  // Weekly tests and mocks: each section's own closed window.
  const scheduled = await prisma.$queryRaw`
    SELECT e.id AS "examId", u.id AS "userId", u.name
    FROM "ExamSchedule" s
    JOIN "Exam" e ON e.id = s."examId"
    JOIN "StudentProfile" p ON p."studentSectionId" = s."sectionId"
    JOIN "User" u ON u.id = p."userId" AND u."createdAt" < s."endAt"
    WHERE ${scope} AND u.role = 'STUDENT' AND u.status = 'ACTIVE'
      AND e.kind IS NOT NULL
      AND e.status = 'PUBLISHED' AND s."endAt" <= CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
      AND COALESCE(e."publishedAt", e."createdAt") < s."endAt"
      AND (e."groupId" IS NULL OR EXISTS (
        SELECT 1 FROM "GroupEnrollment" g WHERE g."groupId" = e."groupId"
          AND g."userId" = u.id AND g.status = 'ACTIVE' AND g."joinedAt" < s."endAt"
      ))
      AND EXISTS (SELECT 1 FROM "Question" q WHERE q."examId" = e.id)
      AND NOT EXISTS (SELECT 1 FROM "ExamAttempt" a WHERE a."examId" = e.id AND a."userId" = u.id)
  `;
  return [...legacy, ...scheduled].sort((a, b) => String(a.name).localeCompare(String(b.name)) || String(a.userId).localeCompare(String(b.userId)));
}
