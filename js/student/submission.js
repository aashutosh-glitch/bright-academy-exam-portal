// ===================== SUBMIT =====================
function confirmSubmit() {
  const answered = Object.keys(answers).filter(k => { const a=answers[k]; return Array.isArray(a)?a.length>0:!!a; }).length;
  const total = activeExam.questions.length;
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
    <span><strong>${violations}</strong> proctoring violations recorded</span>
  </div>`;
  document.getElementById('submitModal').style.display = 'flex';
}
function closeSubmitModal() { document.getElementById('submitModal').style.display='none'; }

let submitBusy = false;

function setSubmitBusy(busy) {
  submitBusy = busy;
  document.getElementById('examModal').inert = busy;
  document.getElementById('confirmSubmission').disabled = busy;
}

// The server owns the deadline and locks grading on finalization. Before cutoff,
// submit only acknowledged answers. A failed request can retry the same attempt.
// See backend/test/submission.test.js for in-flight edits and rollback.
async function finalSubmit() {
  closeSubmitModal();
  if (!activeExam?.preview) await doSubmit();
}
async function autoSubmit() {
  await doSubmit();
}

async function doSubmit() {
  if (submitBusy) return;
  setSubmitBusy(true);
  stopProctor('submitted');
  clearInterval(timerInterval); clearInterval(autoSaveInterval);
  clearTimeout(saveDebounceTimer);

  let score = null;
  let hashHex = '';
  let submittedAt = new Date().toISOString();

  if (activeAttempt) {
    const deadlinePassed = () => activeExam.timerEnabled !== false && Date.now() >= activeAttempt.serverEndAt;
    try {
      if (!deadlinePassed()) await flushFinalSave();
      const result = await window.BrightAPI.submitAttempt(activeAttempt.id);
      activeAttempt = { ...activeAttempt, ...result.attempt };
      answers = activeAttempt.answers;
      score = activeAttempt.score || 0;
      hashHex = activeAttempt.hash || '';
      submittedAt = activeAttempt.submittedAt ? new Date(activeAttempt.submittedAt).toISOString() : submittedAt;
    } catch(e) {
      if (deadlinePassed()) {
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
  } else {
    score = gradeSubmission(activeExam, answers);
    const payload = { userId:session.userId, examId:activeExam.id, answers, submittedAt, violations, score };
    hashHex = await computeSHA256(JSON.stringify(payload));
  }

  // Save to shared data
  const data = getSharedData();
  if (!data.submissions[activeExam.id]) data.submissions[activeExam.id] = {};
  data.submissions[activeExam.id][session.userId] = {
    id: activeAttempt?.id || '',
    userId: session.userId,
    examId: activeExam.id,
    answers,
    submittedAt,
    violations,
    score,
    markingPending: activeAttempt?.markingPending,
    wrongQuestions: activeAttempt?.wrongQuestions,
    hash: hashHex,
    studentName: session.name
  };
  saveSharedData(data);
  renderDashboardStats();

  document.getElementById('submissionHash').textContent = hashHex;
  document.getElementById('submissionScore').textContent = (typeof formatExamScore === 'function'
    ? formatExamScore(score, activeExam)
    : score.toFixed(1)+'%') + (activeAttempt?.markingPending ? ' so far. Your written answers are awaiting marking.' : '');
  const missed = typeof missedQuestionsText === 'function' ? missedQuestionsText(activeAttempt?.wrongQuestions) : '';
  document.getElementById('submissionCopy').textContent = missed || 'Your answers have been graded and cryptographically sealed.';
  const reviewBtn = document.getElementById('submittedReviewBtn');
  if (reviewBtn) {
    reviewBtn.style.display = canOpenSubmittedReview() ? 'inline-flex' : 'none';
  }
  document.getElementById('submittedModal').style.display = 'flex';
}

function canOpenSubmittedReview() {
  if (!activeExam) return false;
  return activeExam.kind !== 'MOCK' || activeExam.answersReleased === true;
}

async function computeSHA256(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('');
}

async function closeExam() {
  document.getElementById('examModal').style.display='none';
  document.getElementById('submittedModal').style.display='none';
  // Submitting a mock can unlock the next one, which only the server knows.
  await syncExamsFromApiIfReady();
  renderDashboardStats();
  renderDashExams(); renderUpcoming(); renderResultsPage();
}
function openSubmittedReview() {
  if (!activeExam) return;
  if (!canOpenSubmittedReview()) {
    showToast('Submit the exam before opening review.', 'warning');
    return;
  }
  document.getElementById('submittedModal').style.display='none';
  document.getElementById('examModal').style.display='none';
  renderDashboardStats();
  renderDashExams(); renderUpcoming(); renderResultsPage();
  openReview(activeExam.id);
}
