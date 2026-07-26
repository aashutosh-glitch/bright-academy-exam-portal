CREATE TYPE "GroupAccessMode" AS ENUM ('ALLOWLIST_CODE', 'APPROVAL_REQUIRED', 'INVITE_ONLY');
CREATE TYPE "EnrollmentStatus" AS ENUM ('ACTIVE', 'PENDING', 'REVOKED');

CREATE TABLE "ExamGroup" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "accessCode" TEXT NOT NULL,
  "accessMode" "GroupAccessMode" NOT NULL DEFAULT 'ALLOWLIST_CODE',
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ExamGroup_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GroupAllowedStudent" (
  "id" TEXT NOT NULL,
  "groupId" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "name" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "GroupAllowedStudent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GroupEnrollment" (
  "id" TEXT NOT NULL,
  "groupId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "status" "EnrollmentStatus" NOT NULL DEFAULT 'ACTIVE',
  "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "GroupEnrollment_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Exam" ADD COLUMN "groupId" TEXT;

CREATE UNIQUE INDEX "ExamGroup_accessCode_key" ON "ExamGroup"("accessCode");
CREATE INDEX "ExamGroup_createdById_idx" ON "ExamGroup"("createdById");
CREATE UNIQUE INDEX "GroupAllowedStudent_groupId_email_key" ON "GroupAllowedStudent"("groupId", "email");
CREATE INDEX "GroupAllowedStudent_email_idx" ON "GroupAllowedStudent"("email");
CREATE UNIQUE INDEX "GroupEnrollment_groupId_userId_key" ON "GroupEnrollment"("groupId", "userId");
CREATE INDEX "GroupEnrollment_userId_status_idx" ON "GroupEnrollment"("userId", "status");
CREATE INDEX "Exam_groupId_idx" ON "Exam"("groupId");

ALTER TABLE "ExamGroup" ADD CONSTRAINT "ExamGroup_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "GroupAllowedStudent" ADD CONSTRAINT "GroupAllowedStudent_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "ExamGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GroupEnrollment" ADD CONSTRAINT "GroupEnrollment_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "ExamGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GroupEnrollment" ADD CONSTRAINT "GroupEnrollment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Exam" ADD CONSTRAINT "Exam_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "ExamGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;
