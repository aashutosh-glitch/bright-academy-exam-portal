let activeExam;
let currentQ = 0;
const violations = 0;
const answers = Object.create(null);
const flaggedQuestions = new Set();

// The shared runner can record input locally without accessing attempt services.
function queueBackendSave() {}
function updateProctorSession() {}

window.addEventListener('message', function initializePreview(event) {
  if (event.source !== window.parent || event.origin !== new URL(location.href).origin) return;
  const { type, questions, title, subject, theme, duration, timerEnabled } = event.data || {};
  if (type !== 'student-paper-preview' || !Array.isArray(questions) || !questions.length) return;
  window.removeEventListener('message', initializePreview);
  activeExam = { questions, preview: true };
  setPreviewTheme(theme === 'dark' ? 'dark' : 'light');
  document.getElementById('examRunnerTitle').textContent = title;
  document.getElementById('examRunnerSubject').textContent = subject;
  document.getElementById('timerDisplay').textContent = timerEnabled === false
    ? 'No timer'
    : Number.isFinite(Number(duration)) ? `${String(duration).padStart(2, '0')}:00` : '--:--';
  document.getElementById('lastSaved').closest('.autosave-note').textContent = 'Preview session';
  document.querySelector('#submitModal .modal-subtitle').textContent = 'Your preview answers are temporary.';
  document.getElementById('examModal').classList.remove('is-hidden');
  renderQuestion();
});

function setPreviewTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.getElementById('examThemeToggle').textContent = theme === 'dark' ? 'Light mode' : 'Dark mode';
}

function toggleStudentThemeMode() {
  setPreviewTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
}

function closePaperPreview() {
  window.parent.postMessage('close-paper-preview', location.origin);
}
