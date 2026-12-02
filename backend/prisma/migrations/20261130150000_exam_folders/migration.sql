CREATE TABLE "ExamFolder" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExamFolder_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Exam" ADD COLUMN "folderId" TEXT;

CREATE UNIQUE INDEX "ExamFolder_createdById_name_key" ON "ExamFolder"("createdById", "name");
CREATE INDEX "ExamFolder_createdById_idx" ON "ExamFolder"("createdById");
CREATE INDEX "Exam_folderId_idx" ON "Exam"("folderId");

ALTER TABLE "ExamFolder" ADD CONSTRAINT "ExamFolder_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Exam" ADD CONSTRAINT "Exam_folderId_fkey"
  FOREIGN KEY ("folderId") REFERENCES "ExamFolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
