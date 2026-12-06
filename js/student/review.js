// ===================== REVIEW MODE =====================
window.reviewState = { exam: null, sub: null, questions: [], index: 0 };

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
  document.getElementById('reviewScore').textContent = typeof formatExamScore === 'function'
    ? formatExamScore(sub.score, exam)
    : sub.score.toFixed(1)+'%';
  const answered = Object.values(sub.answers || {}).filter(answer => Array.isArray(answer) ? answer.length : Boolean(answer)).length;
  const questions = Array.isArray(exam.questions) ? exam.questions : [];
  document.getElementById('reviewAnswered').textContent = answered+'/'+questions.length;
  document.getElementById('reviewViolations').textContent = sub.violations;

  const body = document.getElementById('reviewBody');
  if (!questions.length) {
    body.innerHTML = '<div class="empty-state"><p>No review questions were found for this exam.</p></div>';
    return;
  }
  window.reviewState = { exam, sub, questions, index: 0 };
  if (typeof initReviewProctor === 'function') initReviewProctor(sub.id, exam);
  renderReviewStep();
}

function renderReviewStep() {
  const state = window.reviewState || {};
  const questions = state.questions || [];
  const body = document.getElementById('reviewBody');
  if (!body || !questions.length) return;
  const index = Math.max(0, Math.min(Number(state.index || 0), questions.length - 1));
  state.index = index;
  const q = questions[index];
  body.innerHTML = `
    <div class="review-player">
      <div class="review-player-rail">
        <button class="btn btn-outline review-nav-btn" onclick="previousReviewQuestion()" ${index === 0 ? 'disabled' : ''}>← Previous</button>
        <div class="review-player-progress">
          <div class="review-player-count">Question ${index + 1} of ${questions.length}</div>
          <div class="review-player-track"><span style="width:${((index + 1) / questions.length) * 100}%"></span></div>
        </div>
        <button class="btn btn-primary review-nav-btn" onclick="nextReviewQuestion()" ${index === questions.length - 1 ? 'disabled' : ''}>Next →</button>
      </div>
      ${reviewQuestionCardHTML(q, index, state.sub)}
      <div class="review-player-rail bottom">
        <button class="btn btn-outline review-nav-btn" onclick="previousReviewQuestion()" ${index === 0 ? 'disabled' : ''}>← Previous</button>
        <button class="btn btn-primary review-nav-btn" onclick="nextReviewQuestion()" ${index === questions.length - 1 ? 'disabled' : ''}>Next →</button>
      </div>
    </div>`;
}

function previousReviewQuestion() {
  if (!window.reviewState) return;
  window.reviewState.index = Math.max(0, Number(window.reviewState.index || 0) - 1);
  renderReviewStep();
}

function nextReviewQuestion() {
  if (!window.reviewState) return;
  const total = window.reviewState.questions?.length || 0;
  window.reviewState.index = Math.min(total - 1, Number(window.reviewState.index || 0) + 1);
  renderReviewStep();
}

function reviewQuestionCardHTML(q, i, sub) {
    const type = String(q.type || 'single').toLowerCase();
    const studentAns = sub.answers[q.id] || (type==='multi'?[]:null);
    const correctKeys = Array.isArray(q.correctKeys) ? q.correctKeys : [];

    let result = 'skipped';
    if (type === 'written') {
      if (studentAns) result = 'review';
    } else if (type === 'numeric') {
      if (studentAns) {
        const answer = Number(correctKeys[0] || q.options?.answer);
        const value = Number(studentAns);
        const tolerance = Number(q.options?.tolerance || 0);
        result = Number.isFinite(value) && Number.isFinite(answer) && Math.abs(value - answer) <= tolerance ? 'correct' : 'incorrect';
      }
    } else if (type === 'matrix') {
      if (Array.isArray(studentAns) && studentAns.length > 0) {
        const selected = new Set(studentAns);
        result = correctKeys.every(key => selected.has(key)) && studentAns.length === correctKeys.length ? 'correct' : 'incorrect';
      }
    } else if (type === 'scenario') {
      if (Array.isArray(studentAns) && studentAns.length > 0) {
        const parts = Array.isArray(q.options?.parts) ? q.options.parts : [];
        const feedback = scenarioReviewState(parts, studentAns);
        result = feedback.review ? 'review' : feedback.correct ? 'correct' : 'incorrect';
      }
    } else if (type === 'table') {
      if (Array.isArray(studentAns) && studentAns.length > 0) {
        result = tableQuestionIsCorrect(q, studentAns) ? 'correct' : 'incorrect';
      }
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

    const options = type === 'true_false' ? { TRUE:'True', FALSE:'False' } : answerOptionEntries(q.options || {});
    const optionsHTML = type === 'written'
      ? `<div class="review-written-answer">
          <div class="review-written-label">Student response</div>
          <div class="review-written-text">${studentAns ? escapeHTML(studentAns) : 'No answer written.'}</div>
        </div>`
      : type === 'numeric'
      ? numericReviewHTML(q, studentAns)
      : type === 'matrix'
      ? matrixReviewHTML(q, Array.isArray(studentAns) ? studentAns : [])
      : type === 'scenario'
      ? scenarioReviewHTML(q, Array.isArray(studentAns) ? studentAns : [])
      : type === 'table'
      ? ''
      : Object.entries(options).map(([key, text]) => {
      const isStudentPick = type==='multi' ? studentAns.includes(key) : studentAns===key;
      const isCorrect = correctKeys.includes(key);
      let cls = '';
      if (isCorrect) cls += ' correct-answer';
      if (isStudentPick) cls += ' student-picked';
      return `<div class="review-option${cls}">
        <div class="review-option-key">${escapeHTML(questionOptionLabel(key, q.options))}</div>
        <div class="review-option-text">${formatQuestionText(text)}</div>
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
        ${q.remark ? `<div class="review-remark-text">${formatQuestionText(q.remark)}</div>` : ''}
        ${remarkImageHTML}
        ${remarkVideoHTML}
      </div>` : '';

    const typeLabel = type === 'multi'
      ? ' · Multiple correct'
      : type === 'written'
      ? ' · Written response'
      : type === 'true_false'
      ? ' · True/False'
      : type === 'numeric'
      ? ' · Numeric'
      : type === 'matrix'
      ? ' · Matrix'
      : type === 'scenario'
      ? ' · Scenario'
      : type === 'table'
      ? ' · Table'
      : '';

    return `<div class="review-question-card ${result}">
      <div class="review-q-header">
        <div class="review-q-num">Question ${i+1} · ${Number(q.points || 1)} mark${Number(q.points || 1)!==1?'s':''}${typeLabel}</div>
        ${resultBadge}
      </div>
      <div class="review-q-text">${formatQuestionText(q.text)}</div>
      ${questionImageHTML}
      ${tableFollowUpHTML(q.options?.__imageFollowUpText)}
      ${reviewQuestionContentTablesHTML(q, Array.isArray(studentAns) ? studentAns : [])}
      ${tableFollowUpHTML(q.options?.__tablesFollowUpText)}
      <div class="review-options">${optionsHTML}</div>
      ${remarkHTML}
    </div>`;
}

function tableQuestionIsCorrect(question, answers) {
  const cells = (question.options?.__contentTables || []).flatMap(table => (table.answerCells || []).map(cell => ({ ...cell, tableId: table.id })));
  const responses = new Map(answers.map(item => {
    const [prefix, tableId, row, column, ...rest] = String(item).split(':');
    return [`${prefix}:${tableId}:${row}:${column}`, rest.join(':')];
  }));
  return cells.length > 0 && cells.every(cell => {
    const value = responses.get(`tc:${cell.tableId}:${cell.row}:${cell.column}`);
    if (value === undefined) return false;
    return cell.type === 'number'
      ? Number.isFinite(Number(value)) && Math.abs(Number(value) - Number(cell.answer)) <= Number(cell.tolerance || 0)
      : value === cell.answer;
  });
}

function reviewQuestionContentTablesHTML(question={}, answers=[]) {
  const tables = Array.isArray(question.options?.__contentTables) ? question.options.__contentTables : [];
  if (!tables.length) return '';
  const responses = new Map(answers.map(item => {
    const [prefix, tableId, row, column, ...rest] = String(item).split(':');
    return prefix === 'tc' ? [`${tableId}:${row}:${column}`, rest.join(':')] : ['', ''];
  }));
  return `<div class="question-content-tables review-content-tables">
    ${tables.map((table, tableIndex) => {
      const columns = Array.isArray(table.columns) ? table.columns : [];
      const rows = Array.isArray(table.rows) ? table.rows : [];
      const tableId = table.id || `table${tableIndex + 1}`;
      const answerCells = new Map((table.answerCells || []).map(cell => [`${cell.row}:${cell.column}`, cell]));
      const cellStyles = new Map((table.cellStyles || []).map(cell => [`${cell.row}:${cell.column}`, cell]));
      return `<div class="question-content-table">
        ${table.caption ? `<div class="question-content-table-caption">${formatQuestionText(table.caption)}</div>` : ''}
        <div class="question-content-table-scroll">
          <table>
            <thead><tr>${columns.map(column => `<th>${formatQuestionText(column)}</th>`).join('')}</tr></thead>
            <tbody>
              ${rows.map((row, rowIndex) => `<tr class="table-row-${escapeAttr(table.rowStyles?.[rowIndex] || 'normal')}">${columns.map((_, columnIndex) => {
                const cell = answerCells.get(`${rowIndex}:${columnIndex}`);
                const style = cellStyles.get(`${rowIndex}:${columnIndex}`) || {};
                const styleClass = [style.bold ? 'table-cell-bold' : '', style.indent ? 'table-cell-indent' : ''].filter(Boolean).join(' ');
                const response = responses.get(`${tableId}:${rowIndex}:${columnIndex}`);
                return `<td class="${styleClass}">${formatQuestionText(Array.isArray(row) ? row[columnIndex] || '' : '')}${cell && response !== undefined ? `<small class="table-review-answer">Your answer: ${escapeHTML(response)}${response === cell.answer ? ' · Correct' : ''}</small>` : ''}</td>`;
              }).join('')}</tr>`).join('')}
            </tbody>
          </table>
        </div>
        ${tableFollowUpHTML(table.followUpText)}
      </div>`;
    }).join('')}
  </div>`;
}

function numericReviewHTML(question, studentAns) {
  const answer = question.correctKeys?.[0] || question.options?.answer || '—';
  const tolerance = Number(question.options?.tolerance || 0);
  return `<div class="review-written-answer">
    <div class="review-written-label">Student response</div>
    <div class="review-written-text">${studentAns || 'No answer entered.'}</div>
    <div class="review-written-label mt-sm">Correct answer</div>
    <div class="review-written-text">${escapeHTML(answer)}${tolerance ? ` ± ${tolerance}` : ''}</div>
  </div>`;
}

function matrixReviewHTML(question, studentAns=[]) {
  const rows = Array.isArray(question.options?.rows) ? question.options.rows : [];
  const columns = Array.isArray(question.options?.columns) ? question.options.columns : [];
  const selectedByRow = new Map(studentAns.map(item => String(item).split(':')).filter(parts => parts.length >= 2).map(([rowId, columnId]) => [rowId, columnId]));
  const correctByRow = new Map((question.correctKeys || []).map(item => String(item).split(':')).filter(parts => parts.length >= 2).map(([rowId, columnId]) => [rowId, columnId]));
  return `<div class="review-matrix-wrap">
    <table class="review-matrix-table">
      <thead><tr><th>Statement</th>${columns.map(column => `<th>${escapeHTML(column.label)}</th>`).join('')}</tr></thead>
      <tbody>
        ${rows.map(row => `<tr>
          <td>${escapeHTML(row.text)}</td>
          ${columns.map(column => {
            const isStudent = selectedByRow.get(row.id) === column.id;
            const isCorrect = correctByRow.get(row.id) === column.id;
            return `<td class="${isCorrect ? 'correct-answer' : ''} ${isStudent ? 'student-picked' : ''}">
              ${isStudent || isCorrect ? '●' : '○'}
            </td>`;
          }).join('')}
        </tr>`).join('')}
      </tbody>
    </table>
  </div>`;
}

function scenarioReviewState(parts=[], studentAns=[]) {
  const values = new Map(studentAns.map(item => {
    const [partId, ...rest] = String(item).split(':');
    return [partId, rest.join(':')];
  }));
  let numericCount = 0;
  let correctCount = 0;
  let review = false;
  parts.forEach(part => {
    if (String(part.responseType || 'NUMERIC').toUpperCase() === 'WRITTEN') {
      if (values.has(part.id)) review = true;
      return;
    }
    numericCount++;
    if (['SINGLE', 'MULTI'].includes(part.responseType)) {
      const picked = (values.get(part.id) || '').split(',').sort().join(',');
      if (picked && picked === (part.correctChoices || []).slice().sort().join(',')) correctCount++;
      return;
    }
    const value = Number(values.get(part.id));
    const answer = Number(part.answer);
    const tolerance = Number(part.tolerance || 0);
    if (Number.isFinite(value) && Number.isFinite(answer) && Math.abs(value - answer) <= tolerance) correctCount++;
  });
  return { review, correct: numericCount > 0 && correctCount === numericCount };
}

function scenarioReviewHTML(question, studentAns=[]) {
  const parts = Array.isArray(question.options?.parts) ? question.options.parts : [];
  const values = new Map(studentAns.map(item => {
    const [partId, ...rest] = String(item).split(':');
    return [partId, rest.join(':')];
  }));
  return `<div class="review-scenario-wrap">
    ${parts.map((part, index) => {
      const type = String(part.responseType || 'NUMERIC').toUpperCase();
      const value = values.get(part.id) || '';
      if (['SINGLE', 'MULTI'].includes(type)) {
        const names = keys => keys.map(key => part.choices?.[key]).filter(Boolean).join(', ');
        return `<div class="review-scenario-part">
          <div class="review-written-label">Group ${index + 1} · ${Number(part.points || 1)} marks</div>
          ${part.prompt ? `<div>${formatQuestionText(part.prompt)}</div>` : ''}
          <div>Your answer: ${formatQuestionText(names(value ? value.split(',') : []) || 'No answer entered.')}</div>
          <div>Correct answer: ${formatQuestionText(names(part.correctChoices || []))}</div>
        </div>`;
      }
      return `<div class="review-scenario-part">
        <div class="review-written-label">Part ${index + 1} · ${Number(part.points || 1)} mark${Number(part.points || 1)!==1?'s':''}</div>
        <div class="review-written-text"><strong>${formatQuestionText(part.prompt)}</strong></div>
        <div class="review-written-label mt-sm">Student response</div>
        <div class="review-written-text">${value ? escapeHTML(value) : 'No answer entered.'}</div>
        ${type === 'NUMERIC' ? `<div class="review-written-label mt-sm">Correct answer</div><div class="review-written-text">${escapeHTML(part.answer)}${Number(part.tolerance || 0) ? ` ± ${part.tolerance}` : ''}</div>` : ''}
      </div>`;
    }).join('')}
  </div>`;
}

function closeReview() {
  if (typeof stopReviewProctor === 'function') stopReviewProctor();
  window.reviewState = { exam: null, sub: null, questions: [], index: 0 };
  document.getElementById('reviewShell').style.display='none';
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
