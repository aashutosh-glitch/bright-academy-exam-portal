// ===================== SUBMIT =====================
function confirmSubmit() {
  const answered = countAnswered(examState.answers);
  const total = examState.exam.questions.length;
  document.getElementById('submitSummary').innerHTML = `
  <div class="submit-check-item">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--green-600)" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>
    <span><strong>${answered}</strong> of ${total} questions answered</span>
  </div>
  ${total-answered>0?`<div class="submit-check-item">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--amber-600)" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/></svg>
    <span><strong>${total-answered}</strong> unanswered — will score 0</span>
  </div>`:''}
  <div class="submit-check-item">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
    <span><strong>${examState.violations}</strong> proctoring violations recorded</span>
  </div>`;
  document.getElementById('submitModal').classList.remove('is-hidden');
}
function closeSubmitModal() { document.getElementById('submitModal').classList.add('is-hidden'); }

function setSubmitBusy(busy) {
  examState.submitting = busy;
  document.getElementById('examModal').inert = busy;
  document.getElementById('confirmSubmission').disabled = busy;
}

// The server owns the deadline and locks grading on finalization. Before cutoff,
// submit only acknowledged answers. A failed request can retry the same attempt.
// See backend/test/submission.test.js for in-flight edits and rollback.
async function finalSubmit() {
  if (examState.exam?.preview) closeSubmitModal();
  else await doSubmit();
}
async function autoSubmit() {
  await doSubmit();
}

async function doSubmit() {
  if (!examState.exam || examState.submitting) return;
  // Automatic submission can start while the navigator or confirmation is open.
  closeQuestionNavigator();
  closeSubmitModal();
  setSubmitBusy(true);
  stopProctor('submitted');
  stopExamTimer();
  stopAutoSave();

  let submission;
  const attemptId = examState.attempt?.id;
  try {
    submission = attemptId ? await submitSavedAttempt() : await gradeLocalSubmission();
  } catch (error) {
    if (attemptId && (handleExamAccessRevoked(error, attemptId) || examState.attempt?.id !== attemptId)) return;
    if (attemptId && examDeadlinePassed()) {
      showToast('Time has expired. Refresh to check your submission status.', 'error');
    } else {
      setSubmitBusy(false);
      initProctor();
      startAutoSave();
      startTimer();
      showToast('Submission was not confirmed. Your answers are still here. Please retry.', 'error');
    }
    return;
  }

  saveExamSubmission(submission);
  renderDashboardStats();
  renderSubmittedExam(submission);
}

function examDeadlinePassed() {
  return examState.exam.timerEnabled !== false && examNow() >= examState.attempt.serverEndAt;
}

async function submitSavedAttempt() {
  const submittedAt = new Date().toISOString();
  const attemptId = examState.attempt.id;
  if (!examDeadlinePassed()) await flushFinalSave();
  if (examState.attempt?.id !== attemptId) throw new Error('The active exam changed during submission.');
  const result = await retryExamRequest(
    () => window.BrightAPI.submitAttempt(attemptId),
    () => examState.attempt?.id === attemptId
  );
  if (examState.attempt?.id !== attemptId) throw new Error('The active exam changed during submission.');
  examState.attempt = { ...examState.attempt, ...result.attempt };
  examState.answers = examState.attempt.answers;
  return {
    score: examState.attempt.score || 0,
    hash: examState.attempt.hash || '',
    submittedAt: examState.attempt.submittedAt ? new Date(examState.attempt.submittedAt).toISOString() : submittedAt
  };
}

async function gradeLocalSubmission() {
  const submittedAt = new Date().toISOString();
  const score = gradeSubmission(examState.exam, examState.answers);
  const payload = {
    userId: session.userId, examId: examState.exam.id, answers: examState.answers,
    submittedAt, violations: examState.violations, score
  };
  return { score, hash: await computeSHA256(JSON.stringify(payload)), submittedAt };
}

function saveExamSubmission(submission) {
  const data = getSharedData() || {};
  data.submissions ||= {};
  data.submissions[examState.exam.id] ||= {};
  data.submissions[examState.exam.id][session.userId] = {
    ...submission,
    id: examState.attempt?.id || '',
    userId: session.userId,
    examId: examState.exam.id,
    answers: examState.answers,
    violations: examState.violations,
    studentName: session.name
  };
  saveSharedData(data);
}

function renderSubmittedExam({ score, hash }) {
  document.getElementById('submissionHash').textContent = hash;
  document.getElementById('submissionScore').textContent = typeof formatExamScore === 'function'
    ? formatExamScore(score, examState.exam)
    : score.toFixed(1) + '%';
  document.getElementById('submittedReviewBtn')?.classList.toggle('is-hidden', !canOpenSubmittedReview());
  document.getElementById('submittedModal').classList.remove('is-hidden');
}

function canOpenSubmittedReview() {
  if (!examState.exam) return false;
  return true;
}

async function computeSHA256(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('');
}

function closeExam() {
  document.getElementById('examModal').classList.add('is-hidden');
  document.getElementById('submittedModal').classList.add('is-hidden');
  renderDashboardStats();
  renderDashExams(); renderUpcoming(); renderResultsPage();
}
function openSubmittedReview() {
  if (!examState.exam) return;
  if (!canOpenSubmittedReview()) {
    showToast('Submit the exam before opening review.', 'warning');
    return;
  }
  document.getElementById('submittedModal').classList.add('is-hidden');
  document.getElementById('examModal').classList.add('is-hidden');
  renderDashboardStats();
  renderDashExams(); renderUpcoming(); renderResultsPage();
  openReview(examState.exam.id);
}
