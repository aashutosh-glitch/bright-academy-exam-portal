// ===================== TIMER =====================
function startTimer() {
  if (activeExam?.timerEnabled === false) {
    clearInterval(timerInterval);
    const timer = document.getElementById('examTimer');
    const display = document.getElementById('timerDisplay');
    if (display) display.textContent = 'No timer';
    if (timer) timer.classList.remove('warning', 'danger');
    return;
  }
  const examEnd = activeAttempt?.serverEndAt || Math.min(activeExam.end, activeExam.start + activeExam.duration*60*1000);
  function tick() {
    const remaining = Math.max(0, examEnd - Date.now());
    const mins = Math.floor(remaining/60000);
    const secs = Math.floor((remaining%60000)/1000);
    document.getElementById('timerDisplay').textContent = String(mins).padStart(2,'0')+':'+String(secs).padStart(2,'0');
    const el = document.getElementById('examTimer');
    el.classList.remove('warning','danger');
    if (remaining < 60000) el.classList.add('danger');
    else if (remaining < 300000) el.classList.add('warning');
    if (remaining <= 0) { clearInterval(timerInterval); autoSubmit(); }
  }
  timerInterval = setInterval(tick, 1000);
  tick();
}

let lastSavedAnswers;

function startAutoSave() {
  autoSaveInterval = setInterval(() => {
    if (lastSavedAnswers !== JSON.stringify(answers)) saveAnswersToBackend();
    updateProctorSession();
  }, 30000);
}

function queueBackendSave() {
  clearTimeout(saveDebounceTimer);
  saveDebounceTimer = setTimeout(() => saveAnswersToBackend(), 700);
}

let pendingSave = null;

async function flushFinalSave() {
  if (!activeAttempt) return;
  const attemptId = activeAttempt.id;
  while (activeAttempt?.id === attemptId) {
    if (pendingSave) {
      await pendingSave;
      continue;
    }
    const snapshot = JSON.stringify(answers);
    if (snapshot === lastSavedAnswers) return;
    pendingSave = window.BrightAPI.saveAttemptAnswers(attemptId, JSON.parse(snapshot)).then(ack => {
      if (activeAttempt?.id !== attemptId) return;
      lastSavedAnswers = snapshot;
      document.getElementById('lastSaved').textContent = new Date(ack.savedAt).toLocaleTimeString('en-GB');
    }).finally(() => { pendingSave = null; });
    await pendingSave;
  }
  throw new Error('The active exam changed during the save.');
}

async function saveAnswersToBackend() {
  try {
    await flushFinalSave();
  } catch (error) {
    showToast(error.message || 'Could not auto-save answers.', 'error');
  }
}
