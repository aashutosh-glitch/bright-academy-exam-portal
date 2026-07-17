function managedUserPayload(user) {
  return {
    name: user.name,
    email: user.email,
    role: normalizeRole(user.role) === 'admin' ? 'TEACHER' : String(user.role || 'STUDENT').toUpperCase(),
    password: user.password || undefined,
    status: user.status || 'ACTIVE',
    profile: user.profile || {}
  };
}

function cachedData() {
  try { return JSON.parse(sessionStorage.getItem('ba_shared_data') || '{}'); } catch(e) { return {}; }
}

function saveCachedData(data) {
  sessionStorage.setItem('ba_shared_data', JSON.stringify(data));
}

async function requireBackendAuth() {
  if (!await apiAuthenticated()) throw new Error('Backend login is required.');
}

function normalizeStatus(status) {
  return String(status || 'draft').toLowerCase();
}

function apiStatus(status) {
  return String(status || 'draft').toUpperCase();
}

function normalizeQuestion(question) {
  return {
    id: question.id,
    text: question.text,
    type: String(question.type || 'single').toLowerCase(),
    options: question.options || {},
    correctKeys: question.correctKeys || [],
    remark: question.remark || '',
    points: question.points || 1,
    sortOrder: question.sortOrder || 0
  };
}

function normalizeExam(exam) {
  const questions = (exam.questions || []).map(normalizeQuestion);
  return {
    id: exam.id,
    title: exam.title,
    subject: exam.subject || exam.subjectName || '',
    duration: exam.duration || exam.durationMinutes || 60,
    status: normalizeStatus(exam.status),
    reviewEnabled: Boolean(exam.reviewEnabled),
    start: exam.start || Date.parse(exam.startAt),
    end: exam.end || Date.parse(exam.endAt),
    questions,
    questionCount: Number(exam.questionCount || questions.length || 0)
  };
}

function examPayload(exam) {
  return {
    title: exam.title,
    subjectName: exam.subject,
    durationMinutes: Number(exam.duration),
    startAt: new Date(Number(exam.start)).toISOString(),
    endAt: new Date(Number(exam.end)).toISOString(),
    status: apiStatus(exam.status),
    reviewEnabled: Boolean(exam.reviewEnabled)
  };
}

function questionPayload(question) {
  const payload = {
    text: question.text,
    type: String(question.type || 'single').toUpperCase(),
    options: question.options,
    correctKeys: question.correctKeys,
    remark: question.remark || '',
    points: question.points || 1
  };
  if (question.sortOrder !== undefined) payload.sortOrder = Number(question.sortOrder);
  return payload;
}

function answersPayload(answers={}) {
  return Object.entries(answers)
    .filter(([, selected]) => Array.isArray(selected) || Boolean(selected))
    .map(([questionId, selected]) => ({
      questionId,
      selected: Array.isArray(selected) ? selected : [selected]
    }));
}

function answersObject(answerRows=[]) {
  const result = {};
  answerRows.forEach(answer => {
    const selected = answer.selected || [];
    result[answer.questionId] = selected.length > 1 ? selected.slice() : (selected[0] || '');
  });
  return result;
}
