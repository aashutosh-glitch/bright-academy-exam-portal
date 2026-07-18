// ===================== REVIEW MODE =====================
async function openReview(examId) {
  let exam = null;
  let sub = null;

  if (await window.BrightAPI.isReady()) {
    try {
      const result = await window.BrightAPI.getExamReview(examId);
      exam = result.exam;
      const attempt = result.attempt;
      if (!attempt) { showToast('No submission found for this exam.','error'); return; }
      sub = {
        id: attempt.id,
        answers: attempt.answers || {},
        score: attempt.score || 0,
        violations: attempt.violations || 0,
        hash: attempt.hash || '',
        submittedAt: attempt.submittedAt ? new Date(attempt.submittedAt).toISOString() : new Date().toISOString()
      };
    } catch(e) {
      showToast(e.message || 'Review is not available yet.', e.status === 403 ? 'warning' : 'error');
      return;
    }
  } else {
    const data = getSharedData();
    exam = data.exams.find(e => e.id === examId);
    if (!exam) return;
    sub = (data.submissions[examId]||{})[session.userId];
    if (!sub) { showToast('No submission found for this exam.','error'); return; }
  }

  const review = document.getElementById('reviewShell');
  review.style.display = 'flex';

  document.getElementById('reviewExamTitle').textContent = exam.title;
  document.getElementById('reviewScore').textContent = sub.score.toFixed(1)+'%';
  const answered = Object.values(sub.answers || {}).filter(answer => Array.isArray(answer) ? answer.length : Boolean(answer)).length;
  const questions = Array.isArray(exam.questions) ? exam.questions : [];
  document.getElementById('reviewAnswered').textContent = answered+'/'+questions.length;
  document.getElementById('reviewViolations').textContent = sub.violations;

  const body = document.getElementById('reviewBody');
  if (!questions.length) {
    body.innerHTML = '<div class="empty-state"><p>No review questions were found for this exam.</p></div>';
    return;
  }
  body.innerHTML = questions.map((q, i) => {
    const studentAns = sub.answers[q.id] || (q.type==='multi'?[]:null);
    const correctKeys = Array.isArray(q.correctKeys) ? q.correctKeys : [];

    // Determine result
    let result = 'skipped';
    if (q.type === 'multi') {
      if (studentAns.length > 0) {
        const correct = studentAns.sort().join(',') === correctKeys.sort().join(',');
        result = correct ? 'correct' : 'incorrect';
      }
    } else {
      if (studentAns) result = studentAns === correctKeys[0] ? 'correct' : 'incorrect';
    }

    const resultBadge = result==='correct'
      ? '<span class="badge badge-green badge-dot">Correct</span>'
      : result==='incorrect'
      ? '<span class="badge badge-red badge-dot">Incorrect</span>'
      : '<span class="badge badge-grey badge-dot">Skipped</span>';

    const optionsHTML = Object.entries(q.options || {}).map(([key, text]) => {
      const isStudentPick = q.type==='multi' ? studentAns.includes(key) : studentAns===key;
      const isCorrect = correctKeys.includes(key);
      let cls = '';
      if (isCorrect) cls += ' correct-answer';
      if (isStudentPick) cls += ' student-picked';
      return `<div class="review-option${cls}">
        <div class="review-option-key">${escapeHTML(key)}</div>
        <div class="review-option-text">${escapeHTML(text)}</div>
        ${isCorrect ? '<span class="review-label-correct">✓ Correct</span>' : ''}
        ${isStudentPick && !isCorrect ? '<span class="review-label-wrong">✗ Your answer</span>' : ''}
      </div>`;
    }).join('');

    const questionImageHTML = q.imageData
      ? `<div class="review-question-image"><img src="${escapeAttr(q.imageData)}" alt="Question attachment"></div>`
      : '';

    const remarkImageHTML = q.remarkImageData
      ? `<img class="review-remark-image" src="${escapeAttr(q.remarkImageData)}" alt="Teacher explanation attachment">`
      : '';

    const remarkHTML = q.remark || q.remarkImageData ? `
      <div class="review-remark-box">
        <div class="review-remark-label">Teacher's explanation / remark</div>
        ${q.remark ? `<div class="review-remark-text">${escapeHTML(q.remark)}</div>` : ''}
        ${remarkImageHTML}
      </div>` : '';

    return `<div class="review-question-card ${result}">
      <div class="review-q-header">
        <div class="review-q-num">Question ${i+1} ${q.type==='multi'?'· Multiple correct':''}</div>
        ${resultBadge}
      </div>
      <div class="review-q-text">${escapeHTML(q.text)}</div>
      ${questionImageHTML}
      <div class="review-options">${optionsHTML}</div>
      ${remarkHTML}
    </div>`;
  }).join('');
}

function closeReview() {
  document.getElementById('reviewShell').style.display='none';
}

function escapeHTML(value) {
  return String(value || '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}

function escapeAttr(value) {
  return escapeHTML(value);
}
