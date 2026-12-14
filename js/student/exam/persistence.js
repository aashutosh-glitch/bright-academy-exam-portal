let lastSavedAnswers;
let autoSaveInterval = null;
let saveDebounceTimer = null;

function rememberSavedAnswers() {
  lastSavedAnswers = JSON.stringify(examState.answers);
}

function stopAutoSave() {
  clearInterval(autoSaveInterval);
  clearTimeout(saveDebounceTimer);
}

function startAutoSave() {
  clearInterval(autoSaveInterval);
  autoSaveInterval = setInterval(() => {
    if (lastSavedAnswers !== JSON.stringify(examState.answers)) saveAnswersToBackend();
    updateProctorSession();
  }, 30000);
}

function queueBackendSave() {
  clearTimeout(saveDebounceTimer);
  saveDebounceTimer = setTimeout(() => saveAnswersToBackend(), 700);
}

let pendingSave = null;

function handleExamAccessRevoked(error, attemptId) {
  const cause = error.cause || error;
  if (cause.data?.error?.code !== 'ENROLLMENT_REVOKED') return false;
  markExamAccessRevoked(attemptId);
  return true;
}

function markExamAccessRevoked(attemptId) {
  if (examState.attempt?.id !== attemptId) return;
  examState.attempt = null;
  examState.exam = null;
  examState.answers = {};
  stopExamTimer();
  stopAutoSave();
  stopProctor();
  clearTimeout(proctorEventFlushTimer);
  proctorEventQueue = proctorEventQueue.filter(item => item.attemptId !== attemptId);
  closeSubmitModal();
  closeQuestionNavigator();
  closeExam();
  showToast('Your access to this exam folder was revoked. Your attempt will not be graded.', 'error');
}


async function retryExamRequest(request, canRetry = () => true) {
  const delays = [500, 1500, 3000];
  for (let attempt = 0; ; attempt++) {
    try {
      return await request();
    } catch (error) {
      const cause = error.cause || error;
      const transient = [502, 503, 504].includes(cause.status) || cause.name === 'TypeError' || cause.name === 'TimeoutError';
      if (!transient || attempt === delays.length || !canRetry()) throw error;
      await new Promise(resolve => setTimeout(resolve, delays[attempt] * (0.8 + Math.random() * 0.4)));
      if (!canRetry()) throw error;
    }
  }
}

async function flushFinalSave() {
  if (!examState.attempt) return;
  const attemptId = examState.attempt.id;
  while (examState.attempt?.id === attemptId) {
    if (pendingSave) {
      await pendingSave;
      continue;
    }
    const snapshot = JSON.stringify(examState.answers);
    if (snapshot === lastSavedAnswers) return;
    pendingSave = retryExamRequest(
      () => window.BrightAPI.saveAttemptAnswers(attemptId, JSON.parse(snapshot)),
      () => examState.attempt?.id === attemptId && (examState.exam.timerEnabled === false || examNow() < examState.attempt.serverEndAt)
    ).then(ack => {
      if (examState.attempt?.id !== attemptId) return;
      lastSavedAnswers = snapshot;
      renderAnswerSaveTime(ack.savedAt);
    }).finally(() => { pendingSave = null; });
    await pendingSave;
  }
  throw new Error('The active exam changed during the save.');
}

async function saveAnswersToBackend() {
  const attemptId = examState.attempt?.id;
  try {
    await flushFinalSave();
  } catch (error) {
    if (!handleExamAccessRevoked(error, attemptId)) showToast(error.message || 'Could not auto-save answers.', 'error');
  }
}
