function normalizeAttempt(attempt) {
  if (!attempt) return null;
  const exam = attempt.exam ? normalizeExam({
    ...attempt.exam,
    questions: attempt.exam.questions || Array.from({ length: attempt.exam.questionCount || 0 }, (_, index) => ({
      id: `question_${index}`,
      text: '',
      options: {}
    }))
  }) : null;
  if (exam && attempt.exam?.questionCount) exam.questionCount = attempt.exam.questionCount;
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
  const exam = attempt.exam ? normalizeExam(attempt.exam) : normalized?.exam;
  return {
    ...normalized,
    userId: attempt.userId || normalized?.userId,
    studentName: attempt.user?.name || attempt.studentName || 'Student',
    studentEmail: attempt.user?.email || '',
    status: normalizeStatus(attempt.status),
    exam,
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
