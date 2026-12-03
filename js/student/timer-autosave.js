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
  tick();
  timerInterval = setInterval(tick, 1000);
}

let lastSavedAnswers;

function startAutoSave() {
  lastSavedAnswers = undefined;
  autoSaveInterval = setInterval(() => {
    if (lastSavedAnswers !== JSON.stringify(answers)) saveAnswersToBackend();
    updateProctorSession();
  }, 30000);
}

function queueBackendSave() {
  clearTimeout(saveDebounceTimer);
  saveDebounceTimer = setTimeout(() => saveAnswersToBackend(), 700);
}

async function saveAnswersToBackend() {
  if (!activeAttempt) {
    const now = new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
    document.getElementById('lastSaved').textContent = now;
    return true;
  }
  if (saveInFlight) {
    pendingBackendSave = true;
    return false;
  }
  saveInFlight = true;
  try {
    const attemptId = activeAttempt.id;
    const snapshot = JSON.stringify(answers);
    const result = await window.BrightAPI.saveAttemptAnswers(attemptId, JSON.parse(snapshot));
    if (activeAttempt?.id === attemptId) lastSavedAnswers = snapshot;
    const stamp = result.savedAt ? new Date(result.savedAt) : new Date();
    document.getElementById('lastSaved').textContent = stamp.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
    return true;
  } catch(e) {
    showToast(e.message || 'Could not auto-save answers.', 'error');
    return false;
  } finally {
    saveInFlight = false;
    if (pendingBackendSave) {
      pendingBackendSave = false;
      queueBackendSave();
    }
  }
}
