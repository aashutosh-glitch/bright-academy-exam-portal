-- CreateEnum
CREATE TYPE "ExamKind" AS ENUM ('WEEKLY', 'MOCK');

-- AlterTable
ALTER TABLE "Exam" ADD COLUMN     "kind" "ExamKind";

-- AlterTable
ALTER TABLE "ExamAttempt" ADD COLUMN     "scheduleId" TEXT;

-- CreateTable
CREATE TABLE "ExamSchedule" (
    "id" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExamSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExamSchedule_sectionId_endAt_idx" ON "ExamSchedule"("sectionId", "endAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExamSchedule_examId_sectionId_key" ON "ExamSchedule"("examId", "sectionId");

-- CreateIndex
CREATE INDEX "ExamAttempt_scheduleId_idx" ON "ExamAttempt"("scheduleId");

-- AddForeignKey
ALTER TABLE "ExamSchedule" ADD CONSTRAINT "ExamSchedule_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamSchedule" ADD CONSTRAINT "ExamSchedule_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "StudentSection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamAttempt" ADD CONSTRAINT "ExamAttempt_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "ExamSchedule"("id") ON DELETE SET NULL ON UPDATE CASCADE;
