ALTER TABLE "GroupAllowedStudent" ADD COLUMN "claimedUserId" TEXT;

UPDATE "GroupAllowedStudent" AS invitation
SET "claimedUserId" = enrollment."userId"
FROM "GroupEnrollment" AS enrollment
JOIN "User" AS student ON student.id = enrollment."userId"
WHERE invitation."groupId" = enrollment."groupId"
  AND invitation.email = student.email
  AND student.role = 'STUDENT';
