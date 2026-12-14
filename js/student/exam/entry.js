async function startExam(examId) {
  try {
    const data = getSharedData() || {};
    examState.exam = (data.exams || []).find(e => e.id === examId);
    if (!examState.exam) { showToast('This exam could not be loaded. Refresh the page and try again.', 'error'); return; }
    if (data.submissions?.[examId]?.[session.userId]) {
      showToast('You have already submitted this exam.', 'warning'); return;
    }
    if (!data.activeAttempts?.[examId]) {
      pendingExamId = examId;
      showPreExamPage(0);
      document.getElementById('preExamModal').classList.remove('is-hidden');
      return;
    }
    await startExamAttempt(examId);
  } catch (error) {
    console.error('Could not open exam entry flow:', error);
    showToast(error.message || 'Could not open this exam. Refresh the page and try again.', 'error');
  }
}

let pendingExamId = null;
const preExamPages = [
  {
    title: 'Answering and navigating',
    content: `<div class="pre-exam-columns">
      <section><h3>Answering questions</h3><ul><li>Read each question and its answer instructions carefully.</li><li>Select or enter your answer using the controls provided.</li><li>You can return to a question and change your answer before submitting.</li><li>Your answers are saved automatically while you work.</li></ul></section>
      <section><h3>Moving between questions</h3><ul><li>Select <strong>Previous</strong> or <strong>Next</strong> to move one question at a time.</li><li>Open <strong>Navigator</strong> to jump directly to a question.</li><li>Questions without an answer appear as <strong>Unanswered</strong> in the Navigator.</li></ul></section>
    </div>`
  },
  {
    title: 'Exam progress',
    content: `<section><h3>Track your progress in the Navigator</h3><ul><li><strong>Current</strong> shows the question you are viewing.</li><li><strong>Answered</strong> shows a question with a response.</li><li><strong>Unanswered</strong> includes questions with no response or an incomplete multi-part response.</li><li><strong>Flagged</strong> marks a question you want to review later.</li><li>Select any question number in the Navigator to open it.</li></ul><p>Your progress bar and answered count update as you work. Use the flag control again to remove a flag.</p></section>`
  },
  {
    title: 'Timer, flags, and submission',
    content: `<section><h3>Before you begin</h3><ul><li>Class tests close at the scheduled time for everyone. Open mocks have no countdown.</li><li>When time runs out on a timed exam, your attempt is submitted automatically.</li><li>Select <strong>Submit Exam</strong> when ready. Review the summary, then confirm to submit.</li><li>After submission, your answers are locked and cannot be changed.</li><li>Correct answers are not shown during the exam.</li></ul></section>`
  }
];

function showPreExamPage(index) {
  const page = preExamPages[index];
  const isReady = index === preExamPages.length;
  document.getElementById('preExamStep').textContent = isReady ? 'Ready to begin' : `Instructions ${index + 1} of ${preExamPages.length}`;
  document.getElementById('preExamTitle').textContent = isReady ? 'Start Exam' : page.title;
  document.getElementById('preExamExamTitle').textContent = examState.exam.title;
  document.querySelector('.pre-exam-main').classList.toggle('is-ready', isReady);
  document.querySelector('.pre-exam-main').classList.toggle('is-instructions', !isReady);
  document.querySelector('.pre-exam-intro > p').textContent = isReady
    ? 'Start only when you are ready. Exam monitoring begins when you continue.'
    : 'Please read these instructions before starting. Select Next to continue.';
  document.getElementById('preExamContent').innerHTML = isReady ? '' : page.content;
  document.getElementById('preExamReady').classList.toggle('is-hidden', !isReady);
  document.getElementById('preExamReadyExamTitle').textContent = examState.exam.title;
  document.getElementById('preExamBack').disabled = index === 0;
  document.getElementById('preExamBack').classList.remove('is-hidden');
  document.getElementById('preExamBack').classList.toggle('is-first-page', index === 0);
  document.getElementById('preExamBack').setAttribute('aria-hidden', String(index === 0));
  document.getElementById('preExamNext').classList.toggle('is-hidden', isReady);
  document.getElementById('preExamNext').onclick = () => {
    showPreExamPage(index + 1);
  };
  document.getElementById('preExamStart').onclick = () => {
    const examId = pendingExamId;
    pendingExamId = null;
    document.getElementById('preExamModal').classList.add('is-hidden');
    startExamAttempt(examId);
  };
  document.getElementById('preExamBack').onclick = () => showPreExamPage(index - 1);
}

async function startExamAttempt(examId) {
  const data = getSharedData() || {};
  examState.exam = (data.exams || []).find(e => e.id === examId);
  if (!examState.exam) { showToast('This exam could not be loaded. Refresh the page and try again.', 'error'); return; }
  examState.scenarioGroupIndex = 0;
  examState.renderedCase = null;
  examState.questionIndex = 0;
  examState.answers = {};
  examState.violations = 0;
  examState.attempt = null;
  examState.flagged = new Set();

  try {
    const result = await window.BrightAPI.startAttempt(examId);
    examState.clock = result.clock;
    examState.exam = {
      ...examState.exam,
      ...result.exam,
      reviewEnabled: result.exam.reviewEnabled !== undefined ? result.exam.reviewEnabled : examState.exam.reviewEnabled,
      timerEnabled: result.exam.timerEnabled !== false
    };
    examState.attempt = result.attempt;
    examState.answers = examState.attempt.answers || {};
    rememberSavedAnswers();
    setSubmitBusy(false);
  } catch(e) {
    if (e.status === 403 && /submitted/i.test(e.message)) {
      await syncAttemptsFromApiIfReady();
      renderDashExams(); renderUpcoming(); renderResultsPage();
    }
    showToast(e.message || 'Could not start exam.', 'error');
    return;
  }

  document.getElementById('examModal').classList.remove('is-hidden');
  document.getElementById('examRunnerTitle').textContent = examState.exam.title;
  document.getElementById('examRunnerSubject').textContent = examState.exam.subject;
  updateViolationUI();
  renderQuestionNav();
  renderQuestion();
  startTimer();
  startAutoSave();
  initProctor();
}

