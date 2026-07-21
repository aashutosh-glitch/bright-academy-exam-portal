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
  try {
    const result = await window.BrightAPI.updateReview(examId, enabled);
    upsertExamLocal(result.exam);
    addAuditEntry(enabled?'REVIEW_ENABLED':'REVIEW_DISABLED', examId);
    showToast(`Paper review ${enabled?'enabled':'disabled'} for students.`, enabled?'success':'warning');
    closeModal('reviewControlModal');
    refreshAll();
  } catch(e) {
    showToast(e.message || 'Could not update review settings.', 'error');
  }
}
