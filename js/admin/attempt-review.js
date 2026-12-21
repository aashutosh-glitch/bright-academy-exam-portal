async function openAttemptReview(examId, attemptId) {
  const exam = getExams().find(e => e.id === examId);
  if (!exam) {
    showToast('Exam details are not loaded yet.', 'warning');
    return;
  }
  let attempt = (gradeAttemptCache[examId] || []).find(item => item.id === attemptId);
  if (await window.BrightAPI.isReady()) {
    try {
      const result = await window.BrightAPI.getExamAttempt(examId, attemptId);
      attempt = result.attempt;
      gradeAttemptCache[examId] = (gradeAttemptCache[examId] || []).map(item => item.id === attemptId ? attempt : item);
    } catch (error) {
      showToast(error.message || 'Could not load submission details.', 'error');
      return;
    }
  }
  if (!attempt) {
    showToast('Submission details are not loaded yet.', 'warning');
    return;
  }
  const reviewExam = attempt.exam || exam;
  const questions = reviewExam.questions || exam.questions || [];
  const submittedAt = attempt.submittedAt
    ? new Date(attempt.submittedAt).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})
    : 'Not submitted';
  const score = Number(attempt.score || 0);
  const events = attempt.proctorEvents || [];

  document.getElementById('attemptReviewTitle').textContent = attempt.studentName || attempt.userId || 'Student submission';
  document.getElementById('attemptReviewMeta').textContent = `${reviewExam.title || exam.title} · ${submittedAt} · ${gradeEarnedMarks(score, reviewExam)}/${gradeTotalMarks(reviewExam)} (${score.toFixed(1)}%)`;

  const questionHTML = questions.map((q, index) => {
    const type = String(q.type || 'single').toLowerCase();
    const studentKeys = answerKeysFor(attempt, q);
    const correctKeys = q.correctKeys || [];
    const answered = studentKeys.length > 0;
    const correct = isQuestionCorrect(attempt, q);
    const maxMarks = Number(q.points || 1);
    const awarded = attempt.marks?.[q.id];
    const badge = !answered
      ? '<span class="badge badge-grey">Skipped</span>'
      : type === 'written'
      ? (awarded === undefined
        ? '<span class="badge badge-amber">Awaiting marking</span>'
        : `<span class="badge badge-green badge-dot">Marked ${awarded}/${maxMarks}</span>`)
      : correct
      ? '<span class="badge badge-green badge-dot">Correct</span>'
      : '<span class="badge badge-red badge-dot">Incorrect</span>';
    const options = type === 'true_false' ? { TRUE:'True', FALSE:'False' } : answerOptionEntries(q.options || {});
    const optionsHTML = type === 'written'
      ? `<div class="answer-review-written">
          <strong>Student response</strong>
          <span>${answered ? escapeHTML(studentKeys[0]) : 'No answer written.'}</span>
        </div>
        ${answered && attempt.id ? `<form class="written-mark-form toolbar-row" onsubmit="saveWrittenMark(event,'${escapeAttr(examId)}','${escapeAttr(attempt.id)}','${escapeAttr(q.id)}')">
          <label class="input-label" for="mark-${escapeAttr(q.id)}">Marks awarded (out of ${maxMarks})</label>
          <input class="input-field input-width-sm" id="mark-${escapeAttr(q.id)}" name="marks" type="number" min="0" max="${maxMarks}" step="any" required value="${awarded ?? ''}">
          <button class="btn btn-primary btn-sm">Save mark</button>
        </form>` : ''}`
      : Object.entries(options).map(([key, text]) => {
      const picked = studentKeys.includes(key);
      const right = correctKeys.includes(key);
      const optionClass = right ? 'correct' : picked ? 'picked' : '';
      return `<div class="answer-review-option ${optionClass}">
        <strong class="answer-option-key">${escapeHTML(questionOptionLabel(key, q.options))}</strong>
        <span class="answer-option-text">${formatQuestionText(text)}</span>
        ${right ? '<span class="badge badge-green">Correct</span>' : ''}
        ${picked && !right ? '<span class="badge badge-red">Student</span>' : picked ? '<span class="badge badge-grey">Picked</span>' : ''}
      </div>`;
      }).join('');
    const questionImageHTML = q.imageData
      ? `<div class="answer-review-image"><img src="${escapeHTML(q.imageData)}" alt="Question attachment"></div>`
      : '';
    const remarkImageHTML = q.remarkImageData
      ? `<img class="answer-remark-image" src="${escapeHTML(q.remarkImageData)}" alt="Teacher remark attachment">`
      : '';
    const remarkVideoHTML = q.remarkVideoUrl ? adminReviewVideoHTML(q.remarkVideoUrl) : '';
    const remarkHTML = q.remark || q.remarkImageData || q.remarkVideoUrl
      ? `<div class="answer-remark"><strong class="answer-remark-label">Teacher remark</strong>${q.remark ? formatQuestionText(q.remark) : ''}${remarkImageHTML}${remarkVideoHTML}</div>`
      : '';
    return `<div class="answer-review-card">
      <div class="answer-review-head">
        <strong>Question ${index + 1} · ${Number(q.points || 1)} mark${Number(q.points || 1)!==1?'s':''}${type==='multi'?' · Multiple correct':type==='written'?' · Written response':type==='true_false'?' · True/False':''}</strong>
        ${badge}
      </div>
      <div class="answer-review-text">${formatQuestionText(q.text)}</div>
      ${questionImageHTML}
      ${tableFollowUpHTML(q.options?.__imageFollowUpText)}
      ${questionContentTablesHTML(q, studentKeys)}
      ${tableFollowUpHTML(q.options?.__tablesFollowUpText)}
      <div class="answer-review-options">${optionsHTML}</div>
      ${remarkHTML}
    </div>`;
  }).join('');

  const eventsHTML = events.length ? events.map(event => {
    const dt = event.at ? new Date(event.at).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}) : '';
    const badgeCls = event.severity === 'CRITICAL' || event.severity === 'HIGH' ? 'badge-red' : event.severity === 'WARNING' ? 'badge-amber' : 'badge-grey';
    const metadata = event.metadata || {};
    const context = [
      metadata.mode ? `Mode: ${metadata.mode}` : '',
      metadata.currentQuestion ? `Question ${metadata.currentQuestion}` : '',
      metadata.status ? `Status: ${metadata.status}` : ''
    ].filter(Boolean).join(' · ');
    return `<div class="proctor-event-row">
      <div>
        <strong class="proctor-event-reason">${escapeHTML(proctorEventLabel(event.type))}</strong>
        <div class="proctor-event-detail">${escapeHTML(event.reason || 'Activity recorded')}</div>
        <div class="proctor-event-meta">${escapeHTML(dt)}${context ? ` · ${escapeHTML(context)}` : ''}</div>
      </div>
      <span class="badge ${badgeCls}">${escapeHTML(event.severity || 'INFO')}</span>
    </div>`;
  }).join('') : '<p class="empty-events-note">No proctor events were recorded for this submission.</p>';

  document.getElementById('attemptReviewBody').innerHTML = `
    <div class="attempt-review-summary">
      <div class="profile-field"><span>Student</span><strong>${escapeHTML(attempt.studentName || attempt.userId || 'Student')}</strong></div>
      <div class="profile-field"><span>Score</span><strong>${gradeEarnedMarks(score, reviewExam)}/${gradeTotalMarks(reviewExam)} (${score.toFixed(1)}%)</strong></div>
      <div class="profile-field"><span>Pass mark</span><strong>${Number(reviewExam.passMarks || 40)}/${gradeTotalMarks(reviewExam)}</strong></div>
      <div class="profile-field"><span>Violations</span><strong>${attempt.violations || 0}</strong></div>
      <div class="profile-field"><span>Status</span><strong>${escapeHTML(attempt.status || 'submitted')}</strong></div>
    </div>
    <div class="attempt-hash-box">Hash: ${escapeHTML(attempt.hash || '—')}</div>
    <div class="attempt-review-section"><div class="section-title">Answer sheet</div>${questionHTML || '<p class="empty-events-note">No questions found for this exam.</p>'}</div>
    <div class="attempt-review-section-spaced"><div class="section-title">Proctor events</div><div class="proctor-events-box">${eventsHTML}</div></div>
  `;
  document.getElementById('attemptReviewModal').style.display = 'flex';
}

async function saveWrittenMark(event, examId, attemptId, questionId) {
  event.preventDefault();
  const button = event.target.querySelector('button');
  button.disabled = true;
  const scroller = document.getElementById('attemptReviewBody');
  const scrollTop = scroller.scrollTop;
  try {
    await window.BrightAPI.markWrittenAnswer(examId, attemptId, questionId, Number(event.target.elements.marks.value));
    showToast('Mark saved. The score has been updated.', 'success');
    await openAttemptReview(examId, attemptId);
    scroller.scrollTop = scrollTop;
    renderGrades();
  } catch (error) {
    button.disabled = false;
    showToast(error.message || 'Could not save the mark.', 'error');
  }
}

function adminReviewVideoHTML(value) {
  if (/^data:video\/(mp4|webm|ogg);base64,/i.test(value)) {
    return `<video class="answer-video-player" controls src="${escapeHTML(value)}"></video>`;
  }
  return `<a class="answer-video-link" href="${escapeHTML(value)}" target="_blank" rel="noopener">Open video explanation</a>`;
}

function questionContentTablesHTML(question={}, answers=[]) {
  const tables = Array.isArray(question.options?.__contentTables) ? question.options.__contentTables : [];
  if (!tables.length) return '';
  const responses = new Map(answers.map(item => {
    const [prefix, tableId, row, column, ...rest] = String(item).split(':');
    return prefix === 'tc' ? [`${tableId}:${row}:${column}`, rest.join(':')] : ['', ''];
  }));
  return `<div class="question-content-tables answer-content-tables">
    ${tables.map((table, tableIndex) => {
      const columns = Array.isArray(table.columns) ? table.columns : [];
      const rows = Array.isArray(table.rows) ? table.rows : [];
      const tableId = table.id || `table${tableIndex + 1}`;
      const answerCells = new Map((table.answerCells || []).map(cell => [`${cell.row}:${cell.column}`, cell]));
      const showMarks = answerCells.size > 0;
      const cellStyles = new Map((table.cellStyles || []).map(cell => [`${cell.row}:${cell.column}`, cell]));
      return `<div class="question-content-table">
        ${table.caption ? `<div class="question-content-table-caption">${formatQuestionText(table.caption)}</div>` : ''}
        <div class="question-content-table-scroll">
          <table>
            <thead><tr>${columns.map(column => `<th>${formatQuestionText(column)}</th>`).join('')}${showMarks ? '<th scope="col">Row marks</th>' : ''}</tr></thead>
            <tbody>
              ${rows.map((row, rowIndex) => {
                let earned = 0;
                let available = 0;
                return `<tr class="table-row-${escapeAttr(table.rowStyles?.[rowIndex] || 'normal')}">${columns.map((_, columnIndex) => {
                const cell = answerCells.get(`${rowIndex}:${columnIndex}`);
                const style = cellStyles.get(`${rowIndex}:${columnIndex}`) || {};
                const styleClass = [style.bold ? 'table-cell-bold' : '', style.indent ? 'table-cell-indent' : ''].filter(Boolean).join(' ');
                const response = responses.get(`${tableId}:${rowIndex}:${columnIndex}`);
                const correct = response !== undefined && (cell?.type === 'number' ? Math.abs(Number(response) - Number(cell.answer)) <= Number(cell.tolerance || 0) : response === cell?.answer);
                const marks = cell ? Number(cell.weight ?? 1) : 0;
                if (correct) earned += marks;
                available += marks;
                return `<td class="${styleClass}">${formatQuestionText(Array.isArray(row) ? row[columnIndex] || '' : '')}${cell?.answer !== undefined && cell.answer !== '' ? `<small class="table-review-answer">Expected: ${escapeHTML(cell.answer)}</small>` : ''}${cell && response !== undefined ? `<small class="table-review-answer">Student answer: ${escapeHTML(response)}${Number(cell.weight ?? 1) === 0 ? ' · Working cell' : correct ? ' · Correct' : ' · Incorrect'}</small>` : ''}${cell ? `<small class="table-review-answer">${correct ? marks : 0} / ${marks} marks</small>` : ''}</td>`;
              }).join('')}${showMarks ? `<td>${Number(earned.toFixed(2))} / ${Number(available.toFixed(2))}</td>` : ''}</tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
        ${tableFollowUpHTML(table.followUpText)}
      </div>`;
    }).join('')}
  </div>`;
}
