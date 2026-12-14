function normalizeAttempt(attempt) {
  if (!attempt) return null;
  const exam = attempt.exam ? normalizeExam(attempt.exam) : null;
  return {
    id: attempt.id,
    examId: attempt.examId,
    status: normalizeStatus(attempt.status),
    serverEndAt: attempt.serverEndAt ? Date.parse(attempt.serverEndAt) : null,
    startedAt: attempt.startedAt ? Date.parse(attempt.startedAt) : null,
    submittedAt: attempt.submittedAt ? Date.parse(attempt.submittedAt) : null,
    score: typeof attempt.score === 'number' ? attempt.score : null,
    hash: attempt.submissionHash || '',
    violations: attempt.violationCount || 0,
    answers: answersObject(attempt.answers || []),
    exam
  };
}

function normalizeStaffAttempt(attempt) {
  const normalized = normalizeAttempt(attempt);
  return {
    ...normalized,
    userId: attempt.userId || normalized?.userId,
    studentName: attempt.user?.name || attempt.studentName || 'Student',
    studentEmail: attempt.user?.email || '',
    rollNumber: attempt.user?.studentProfile?.rollNumber || '',
    className: attempt.user?.studentProfile?.className || '',
    status: normalizeStatus(attempt.status),
    proctorEvents: (attempt.proctorEvents || []).map(event => ({
      id: event.id,
      type: event.type,
      reason: event.reason,
      severity: event.severity,
      at: event.createdAt || event.at,
      metadata: event.metadata || {}
    }))
  };
}
