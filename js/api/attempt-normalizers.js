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
    marks: Object.fromEntries((attempt.answers || [])
      .filter(answer => typeof answer.marksAwarded === 'number')
      .map(answer => [answer.questionId, answer.marksAwarded])),
    markingPending: attempt.markingPending === true,
    wrongQuestions: Array.isArray(attempt.wrongQuestions) ? attempt.wrongQuestions : null, // mocks only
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
    sectionName: attempt.sectionName || '',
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
