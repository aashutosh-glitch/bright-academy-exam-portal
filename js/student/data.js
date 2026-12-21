function getExams() { return (getSharedData()||{}).exams||[]; }
function getSubmissions() { return (getSharedData()||{}).submissions||{}; }
function getMyGroups() { return (getSharedData()||{}).groups||[]; }

async function syncMyGroupsFromApiIfReady() {
  try {
    if (!await window.BrightAPI.isReady()) return false;
    const result = await window.BrightAPI.listMyGroups();
    const data = getSharedData() || {};
    data.groups = result.groups || [];
    saveSharedData(data);
    return true;
  } catch(e) {
    showToast(e.message || 'Could not load exam groups.', 'error');
    return false;
  }
}

async function syncExamsFromApiIfReady() {
  try {
    if (!await window.BrightAPI.isReady()) return false;
    const result = await window.BrightAPI.listExams();
    const data = getSharedData() || {};
    data.exams = result.exams || [];
    saveSharedData(data);
    return true;
  } catch(e) {
    showToast(e.message || 'Could not load exams from backend.', 'error');
    return false;
  }
}

async function syncAttemptsFromApiIfReady() {
  try {
    if (!await window.BrightAPI.isReady()) return false;
    const result = await window.BrightAPI.listMyAttempts();
    const attempts = result.attempts || [];
    const data = getSharedData() || {};
    if (!data.submissions) data.submissions = {};
    if (!data.exams) data.exams = [];
    data.activeAttempts = Object.fromEntries(attempts.filter(attempt => ['started', 'in_progress'].includes(attempt.status)).map(attempt => [attempt.examId, attempt]));

    const knownExamIds = new Set(data.exams.map(exam => exam.id));
    attempts.forEach(attempt => {
      if (!attempt.examId || !['submitted', 'auto_submitted'].includes(attempt.status)) return;
      if (attempt.exam && !knownExamIds.has(attempt.exam.id)) {
        data.exams.push(attempt.exam);
        knownExamIds.add(attempt.exam.id);
      }
      if (!data.submissions[attempt.examId]) data.submissions[attempt.examId] = {};
      data.submissions[attempt.examId][session.userId] = {
        id: attempt.id,
        userId: session.userId,
        examId: attempt.examId,
        answers: attempt.answers || {},
        submittedAt: attempt.submittedAt ? new Date(attempt.submittedAt).toISOString() : new Date().toISOString(),
        violations: attempt.violations || 0,
        score: attempt.score,
        markingPending: attempt.markingPending,
        wrongQuestions: attempt.wrongQuestions,
        hash: attempt.hash || '',
        studentName: session.name
      };
    });
    saveSharedData(data);
    return true;
  } catch(e) {
    showToast(e.message || 'Could not load attempts from backend.', 'error');
    return false;
  }
}
