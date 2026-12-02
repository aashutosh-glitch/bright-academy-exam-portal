BEGIN;
UPDATE "Exam"
SET "endAt" = "startAt" + "durationMinutes" * interval '1 minute'
WHERE "timerEnabled" AND "endAt" > "startAt" + "durationMinutes" * interval '1 minute';

UPDATE "ExamAttempt" a
SET "serverEndAt" = e."endAt"
FROM "Exam" e
WHERE a."examId" = e.id AND e."timerEnabled"
  AND a.status IN ('STARTED', 'IN_PROGRESS') AND a."serverEndAt" > e."endAt";
COMMIT;
