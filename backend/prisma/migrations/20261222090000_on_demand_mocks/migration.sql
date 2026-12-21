-- AlterTable
ALTER TABLE "ExamSchedule" ADD COLUMN     "answersReleasedAt" TIMESTAMP(3),
ADD COLUMN     "mockNumber" INTEGER,
ALTER COLUMN "endAt" DROP NOT NULL;

