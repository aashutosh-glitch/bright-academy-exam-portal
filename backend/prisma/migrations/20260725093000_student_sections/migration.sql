CREATE TABLE "StudentSection" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentSection_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StudentSection_name_key" ON "StudentSection"("name");

ALTER TABLE "StudentProfile" ADD COLUMN "studentSectionId" TEXT;

CREATE INDEX "StudentProfile_studentSectionId_idx" ON "StudentProfile"("studentSectionId");

ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_studentSectionId_fkey"
FOREIGN KEY ("studentSectionId") REFERENCES "StudentSection"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
