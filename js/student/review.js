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
    const type = String(q.type || 'single').toLowerCase();
    const studentAns = sub.answers[q.id] || (type==='multi'?[]:null);
    const correctKeys = Array.isArray(q.correctKeys) ? q.correctKeys : [];

    // Determine result
    let result = 'skipped';
    if (type === 'written') {
      if (studentAns) result = 'review';
    } else if (type === 'multi') {
      if (studentAns.length > 0) {
        const correct = studentAns.slice().sort().join(',') === correctKeys.slice().sort().join(',');
        result = correct ? 'correct' : 'incorrect';
      }
    } else {
      if (studentAns) result = studentAns === correctKeys[0] ? 'correct' : 'incorrect';
    }

    const resultBadge = result==='correct'
      ? '<span class="badge badge-green badge-dot">Correct</span>'
      : result==='incorrect'
      ? '<span class="badge badge-red badge-dot">Incorrect</span>'
      : result==='review'
      ? '<span class="badge badge-amber badge-dot">For review</span>'
      : '<span class="badge badge-grey badge-dot">Skipped</span>';

    const options = type === 'true_false' ? { TRUE:'True', FALSE:'False' } : (q.options || {});
    const optionsHTML = type === 'written'
      ? `<div class="review-written-answer">
          <div class="review-written-label">Student response</div>
          <div class="review-written-text">${studentAns ? escapeHTML(studentAns) : 'No answer written.'}</div>
        </div>`
      : Object.entries(options).map(([key, text]) => {
      const isStudentPick = type==='multi' ? studentAns.includes(key) : studentAns===key;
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
    const remarkVideoHTML = q.remarkVideoUrl ? reviewVideoHTML(q.remarkVideoUrl) : '';

    const remarkHTML = q.remark || q.remarkImageData || q.remarkVideoUrl ? `
      <div class="review-remark-box">
        <div class="review-remark-label">Teacher's explanation / remark</div>
        ${q.remark ? `<div class="review-remark-text">${escapeHTML(q.remark)}</div>` : ''}
        ${remarkImageHTML}
        ${remarkVideoHTML}
      </div>` : '';

    const typeLabel = type === 'multi'
      ? ' · Multiple correct'
      : type === 'written'
      ? ' · Written response'
      : type === 'true_false'
      ? ' · True/False'
      : '';

    return `<div class="review-question-card ${result}">
      <div class="review-q-header">
        <div class="review-q-num">Question ${i+1} · ${Number(q.points || 1)} mark${Number(q.points || 1)!==1?'s':''}${typeLabel}</div>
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

function reviewVideoHTML(url) {
  if (/^data:video\/(mp4|webm|ogg);base64,/i.test(url)) {
    return `<video class="review-video-player" controls src="${escapeAttr(url)}"></video>`;
  }
  const embedUrl = videoEmbedUrl(url);
  if (embedUrl) {
    return `<div class="review-video-wrap"><iframe src="${escapeAttr(embedUrl)}" title="Teacher video explanation" allowfullscreen loading="lazy"></iframe></div>`;
  }
  if (/\.(mp4|webm|ogg)(\?.*)?$/i.test(url)) {
    return `<video class="review-video-player" controls src="${escapeAttr(url)}"></video>`;
  }
  return `<a class="review-video-link" href="${escapeAttr(url)}" target="_blank" rel="noopener">Open teacher video explanation</a>`;
}

function videoEmbedUrl(url) {
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes('youtube.com')) {
      const id = parsed.searchParams.get('v') || parsed.pathname.split('/').filter(Boolean).pop();
      return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : '';
    }
    if (parsed.hostname === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : '';
    }
    if (parsed.hostname.includes('vimeo.com')) {
      const id = parsed.pathname.split('/').filter(Boolean).pop();
      return id ? `https://player.vimeo.com/video/${encodeURIComponent(id)}` : '';
    }
  } catch(e) {}
  return '';
}
