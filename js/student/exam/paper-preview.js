let activeExam;
let currentQ = 0;
const answers = Object.create(null);
const flaggedQuestions = new Set();

// The shared runner can record input locally without accessing attempt services.
function queueBackendSave() {}
function updateProctorSession() {}

window.addEventListener('message', function initializePreview(event) {
  if (event.source !== window.parent || event.origin !== new URL(location.href).origin) return;
  const { type, questions, title, subject, theme } = event.data || {};
  if (type !== 'student-paper-preview' || !Array.isArray(questions) || !questions.length) return;
  window.removeEventListener('message', initializePreview);
  activeExam = { questions, preview: true };
  document.documentElement.dataset.theme = theme === 'dark' ? 'dark' : 'light';
  document.getElementById('examRunnerTitle').textContent = title;
  document.getElementById('examRunnerSubject').textContent = subject;
  document.getElementById('examModal').classList.remove('is-hidden');
  renderQuestion();
});
