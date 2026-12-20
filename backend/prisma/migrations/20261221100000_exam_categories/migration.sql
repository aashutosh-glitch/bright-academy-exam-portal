CREATE TYPE "ExamType" AS ENUM ('WEEKLY', 'MOCK');
ALTER TABLE "Exam" ADD COLUMN "examType" "ExamType" NOT NULL DEFAULT 'WEEKLY';
UPDATE "Exam" SET "examType" = 'MOCK' WHERE "timerEnabled" = false;
