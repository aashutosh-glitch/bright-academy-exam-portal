// ===================== REVIEW CONTROL =====================
function openReviewControl(examId) {
  const exam = getExams().find(e=>e.id===examId);
  if (!exam) return;
  document.getElementById('reviewControlExamId').value = examId;
  document.getElementById('reviewControlExamName').textContent = exam.title;
  document.getElementById('reviewToggle').checked = !!exam.reviewEnabled;
  document.getElementById('reviewControlModal').style.display = 'flex';
}

async function saveReviewSettings() {
  const examId = document.getElementById('reviewControlExamId').value;
  return runAdminActionOnce(`review:save:${examId}`, () => saveReviewSettingsUnlocked(), {
    buttonSelector: '#reviewControlModal .btn-primary',
    busyText: 'Saving...'
  });
}

async function saveReviewSettingsUnlocked() {
  const examId = document.getElementById('reviewControlExamId').value;
  const enabled = document.getElementById('reviewToggle').checked;
  const exam = getExams().find(e => e.id === examId);
  try {
    if (enabled && exam?.timerEnabled === false && !exam.reviewEnabled) {
      const sitting = (await window.BrightAPI.getProctorFeed(examId)).attempts?.length || 0;
      const who = sitting
        ? `, and the ${sitting} student${sitting === 1 ? '' : 's'} still sitting it will be submitted with the answers saved so far`
        : '';
      if (!confirm(`Turning review on closes this open-anytime paper: no new students can start${who}. Continue?`)) {
        document.getElementById('reviewToggle').checked = false;
        return;
      }
    }
    const result = await window.BrightAPI.updateReview(examId, enabled);
    upsertExamLocal(result.exam);
    addAuditEntry(enabled?'REVIEW_ENABLED':'REVIEW_DISABLED', examId);
    const ended = result.endedAttempts ? ` The paper is closed and ${result.endedAttempts} unfinished paper${result.endedAttempts === 1 ? ' was' : 's were'} submitted.` : '';
    showToast(`Paper review ${enabled?'enabled':'disabled'} for students.${ended}`, enabled?'success':'warning');
    closeModal('reviewControlModal');
    refreshAll();
  } catch(e) {
    showToast(e.message || 'Could not update review settings.', 'error');
  }
}
