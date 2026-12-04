-- Supports autoSubmitExpiredAttempts: WHERE status IN (...) AND "serverEndAt" <= now().
CREATE INDEX "ExamAttempt_status_serverEndAt_idx" ON "ExamAttempt"("status", "serverEndAt");
