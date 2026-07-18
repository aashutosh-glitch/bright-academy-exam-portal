ALTER TABLE "Exam" ADD COLUMN "timerEnabled" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Question" ADD COLUMN "imageData" TEXT;
ALTER TABLE "Question" ADD COLUMN "remarkImageData" TEXT;
