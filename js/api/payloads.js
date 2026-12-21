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

async function requireBackendAuth() {
  const result = await apiRequest('/auth/me');
  if (!result?.user) throw new Error('Backend login is required.');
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
    imageData: question.imageData || '',
    type: String(question.type || 'single').toLowerCase(),
    options: question.options || {},
    correctKeys: question.correctKeys || [],
    remark: question.remark || '',
    remarkImageData: question.remarkImageData || '',
    remarkVideoUrl: question.remarkVideoUrl || '',
    points: question.points || 1,
    sortOrder: question.sortOrder || 0,
    updatedAt: question.updatedAt
  };
}

function normalizeExam(exam) {
  const hasQuestions = Array.isArray(exam.questions);
  const questions = hasQuestions ? exam.questions.map(normalizeQuestion) : undefined;
  return {
    id: exam.id,
    title: exam.title,
    groupId: exam.groupId || '',
    group: exam.group || null,
    folderId: exam.folderId || '',
    folder: exam.folder || null,
    createdAt: exam.createdAt || '',
    subject: exam.subject || exam.subjectName || '',
    kind: exam.kind ? String(exam.kind).toUpperCase() : '',
    schedules: exam.schedules, // undefined when a response leaves them out; upsertExamLocal keeps the known ones
    duration: exam.duration || exam.durationMinutes || 60,
    totalMarks: Number(exam.totalMarks || 100),
    passMarks: Number(exam.passMarks || 40),
    missed: exam.missed === true,
    timerEnabled: exam.timerEnabled !== false,
    status: normalizeStatus(exam.status),
    reviewEnabled: Boolean(exam.reviewEnabled),
    start: exam.start || Date.parse(exam.startAt),
    // An on-demand mock never closes: use the latest valid date, which survives JSON in sessionStorage (Infinity would not).
    end: exam.end || (exam.endAt === null ? 8.64e15 : Date.parse(exam.endAt)),
    openEnded: exam.openEnded === true || exam.endAt === null,
    mockNumber: exam.mockNumber || null,
    lockedBy: exam.lockedBy || null, // the earlier mock number this student must submit first
    answersReleased: exam.answersReleased === true,
    questions,
    questionsLoaded: hasQuestions,
    questionCount: Number(exam.questionCount || questions?.length || 0)
  };
}

function examPayload(exam) {
  return {
    title: exam.title,
    groupId: exam.groupId || null,
    folderId: exam.folderId || null,
    subjectName: exam.subject,
    kind: exam.kind || null,
    durationMinutes: Number(exam.duration),
    totalMarks: Number(exam.totalMarks || 100),
    passMarks: Number(exam.passMarks || 40),
    timerEnabled: exam.timerEnabled !== false,
    startAt: new Date(Number(exam.start)).toISOString(),
    endAt: new Date(Number(exam.end)).toISOString(),
    status: apiStatus(exam.status),
    reviewEnabled: Boolean(exam.reviewEnabled)
  };
}

function questionPayload(question) {
  const payload = {
    text: question.text,
    imageData: question.imageData || '',
    type: String(question.type || 'single').toUpperCase(),
    options: question.options,
    correctKeys: question.correctKeys,
    remark: question.remark || '',
    remarkImageData: question.remarkImageData || '',
    remarkVideoUrl: question.remarkVideoUrl || '',
    points: question.points || 1
  };
  if (question.sortOrder !== undefined) payload.sortOrder = Number(question.sortOrder);
  if (question.authorSection) payload.authorSection = question.authorSection;
  return payload;
}

function answersPayload(answers={}) {
  return Object.entries(answers)
    .map(([questionId, selected]) => ({
      questionId,
      selected: Array.isArray(selected) ? selected : selected ? [selected] : []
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
