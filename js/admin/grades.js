// ===================== GRADES =====================
function gradeTotalMarks(exam) {
  return Number(exam?.totalMarks || 100);
}

function gradePassPercent(exam) {
  const total = gradeTotalMarks(exam);
  const pass = Number(exam?.passMarks || 40);
  return total ? (pass / total) * 100 : 40;
}

function gradeEarnedMarks(score, exam) {
  return Number(((Number(score || 0) / 100) * gradeTotalMarks(exam)).toFixed(1));
}

function gradeLabelFor(score, exam) {
  return Number(score || 0) >= gradePassPercent(exam) ? 'Pass' : 'Fail';
}

function formatGradeScore(score, exam) {
  return `${gradeEarnedMarks(score, exam)}/${gradeTotalMarks(exam)} <span class="score-suffix">(${Number(score || 0).toFixed(1)}%)</span>`;
}

function renderGradeExamSelect() {
  const el = document.getElementById('gradeExamSelect');
  if (!el) return;
  el.innerHTML = getExams().map(e=>`<option value="${e.id}">${e.title}</option>`).join('');
}

async function loadGradeEntries(exam) {
  if (!exam) return [];
  try {
    if (await window.BrightAPI.isReady()) {
      const result = await window.BrightAPI.listExamAttempts(exam.id);
      const attempts = (result.attempts || []).filter(attempt => ['submitted','auto_submitted'].includes(attempt.status));
      gradeAttemptCache[exam.id] = attempts;
      return attempts.map(attempt => ({
        id: attempt.id,
        userId: attempt.userId,
        studentName: attempt.studentName,
        studentEmail: attempt.studentEmail,
        score: attempt.score || 0,
        submittedAt: attempt.submittedAt ? new Date(attempt.submittedAt).toISOString() : '',
        violations: attempt.violations || 0,
        hash: attempt.hash || '',
        answers: attempt.answers || {},
        status: attempt.status,
        proctorEvents: attempt.proctorEvents || [],
        exam: attempt.exam || exam
      }));
    }
  } catch(e) {
    console.warn('Using local grade data:', e.message);
  }
  const examSubs = getSubs()[exam.id] || {};
  gradeAttemptCache[exam.id] = Object.values(examSubs).map(sub => ({ ...sub, id: sub.id || `${exam.id}:${sub.userId}`, exam }));
  return gradeAttemptCache[exam.id];
}

async function renderGrades() {
  const el = document.getElementById('gradeExamSelect');
  if (!el) return;
  const examId = el.value;
  const exam = getExams().find(e=>e.id===examId);

  const tbody = document.getElementById('gradeRows');
  if (!tbody) return;

  if (!exam) {
    tbody.innerHTML = '<tr><td colspan="7" class="table-empty">Select an exam to review submissions.</td></tr>';
    renderScoreChart([], null);
    return;
  }

  tbody.innerHTML = '<tr><td colspan="7" class="table-empty">Loading submissions...</td></tr>';
  const entries = await loadGradeEntries(exam);
  if (!entries.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="table-empty">No submissions for this exam yet.</td></tr>';
    renderScoreChart([], exam);
    return;
  }

  tbody.innerHTML = entries.map(sub=>{
    const score = sub.score||0;
    const resultLabel = gradeLabelFor(score, sub.exam || exam);
    const gc = resultLabel === 'Pass' ? 'badge-green' : 'badge-red';
    const dt = new Date(sub.submittedAt).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
    return `<tr>
      <td><strong>${sub.studentName||sub.userId}</strong></td>
      <td><strong>${formatGradeScore(score, sub.exam || exam)}</strong></td>
      <td><span class="badge ${gc} badge-dot">${resultLabel}</span></td>
      <td class="table-muted">${dt}</td>
      <td>${sub.violations>0?`<span class="badge badge-amber">${sub.violations}</span>`:'<span class="badge badge-grey">0</span>'}</td>
      <td><code class="mono-code-muted">${(sub.hash||'').substr(0,16)}…</code></td>
      <td><button class="btn btn-outline btn-sm" onclick="openAttemptReview('${exam.id}','${sub.id}')">Review</button></td>
    </tr>`;
  }).join('');

  renderScoreChart(entries, exam);
}

function renderScoreChart(entries, exam) {
  const dist = document.getElementById('scoreDist');
  const hardQ = document.getElementById('hardQList');
  if (!dist) return;

  const scores = entries.map(s=>s.score||0);
  const buckets = [
    {label:'90–100', count:scores.filter(s=>s>=90).length},
    {label:'75–89',  count:scores.filter(s=>s>=75&&s<90).length},
    {label:'60–74',  count:scores.filter(s=>s>=60&&s<75).length},
    {label:'0–59',   count:scores.filter(s=>s<60).length},
  ];
  const max = Math.max(...buckets.map(b=>b.count),1);
  dist.innerHTML = buckets.map(b=>`
    <div class="score-bar-row">
      <span class="score-bar-label">${b.label}</span>
      <div class="score-bar-track"><div class="score-bar-fill" data-width="${(b.count/max*100).toFixed(0)}"></div></div>
      <span class="score-bar-n">${b.count}</span>
    </div>`).join('') || '<p class="empty-chart-note">No data yet.</p>';
  dist.querySelectorAll('[data-width]').forEach(bar => {
    bar.style.width = `${Number(bar.dataset.width || 0)}%`;
  });

  if (hardQ && exam && exam.questions.length) {
    const subList = entries.length ? entries : Object.values(getSubs()[exam.id]||{});
    const questionStats = exam.questions.map((q, index) => questionDifficultyStats(q, subList, index));
    const autoStats = questionStats
      .filter(stat => !stat.manual)
      .sort((a,b) => b.failRate - a.failRate || b.skipped - a.skipped)
      .slice(0,4);
    const manualStats = questionStats.filter(stat => stat.manual && stat.attempted > 0).slice(0,3);

    const autoHTML = autoStats.length ? autoStats.map(stat=>`
      <div class="hard-q-item enhanced">
        <span class="hard-q-pct">${stat.total ? `${stat.failRate}%` : '—'}</span>
        <div class="hard-q-detail">
          <div class="hard-question-text">Q${stat.number}. ${escapeHTML(stat.text.substr(0,90))}${stat.text.length>90?'…':''}</div>
          <div class="hard-q-meta">
            <span>${stat.difficulty}</span>
            <span>Attempted ${stat.attempted}/${stat.total}</span>
            <span>${stat.correct} correct</span>
            <span>${stat.wrong} wrong</span>
            <span>${stat.skipped} skipped</span>
          </div>
        </div>
      </div>`).join('') : '<p class="empty-chart-note">No auto-gradable question data yet.</p>';

    const manualHTML = manualStats.length ? `
      <div class="manual-review-heading">Manual review questions</div>
      ${manualStats.map(stat => `<div class="hard-q-item manual">
        <span class="hard-q-pct">${stat.attempted}/${stat.total}</span>
        <div class="hard-q-detail">
          <div class="hard-question-text">Q${stat.number}. ${escapeHTML(stat.text.substr(0,90))}${stat.text.length>90?'…':''}</div>
          <div class="hard-q-meta"><span>Needs teacher review</span><span>${stat.skipped} skipped</span></div>
        </div>
      </div>`).join('')}` : '';

    hardQ.innerHTML = autoHTML + manualHTML;
  } else if (hardQ) {
    hardQ.innerHTML = '<p class="empty-chart-note">No submissions yet.</p>';
  }
}

function questionDifficultyStats(question, submissions=[], index=0) {
  const total = submissions.length;
  const type = String(question.type || 'single').toLowerCase();
  const manual = type === 'written';
  let attempted = 0;
  let correct = 0;

  submissions.forEach(sub => {
    const answers = answerKeysFor(sub, question);
    if (answers.length) attempted++;
    if (!manual && answers.length && isQuestionCorrect(sub, question)) correct++;
  });

  const skipped = total - attempted;
  const wrong = manual ? 0 : Math.max(0, attempted - correct);
  const failRate = total ? Math.round(((wrong + skipped) / total) * 100) : 0;
  const difficulty = failRate >= 70 ? 'Hard' : failRate >= 35 ? 'Medium' : 'Easy';
  return {
    number: index + 1,
    text: question.text || 'Untitled question',
    total,
    attempted,
    correct,
    wrong,
    skipped,
    failRate,
    difficulty,
    manual
  };
}

function answerKeysFor(sub, q) {
  const value = (sub.answers || {})[q.id];
  if (Array.isArray(value)) return value.slice();
  if (value && Array.isArray(value.selected)) return value.selected.slice();
  if (typeof value === 'string' && value) return [value];
  return [];
}

function isQuestionCorrect(sub, q) {
  const type = String(q.type || 'single').toLowerCase();
  const answers = answerKeysFor(sub, q);
  if (!answers.length || type === 'written') return false;

  if (type === 'numeric') {
    const value = Number(answers[0]);
    const answer = Number(q.correctKeys?.[0] || q.options?.answer);
    const tolerance = Number(q.options?.tolerance || 0);
    return Number.isFinite(value) && Number.isFinite(answer) && Math.abs(value - answer) <= tolerance;
  }

  if (type === 'matrix') {
    const rows = Array.isArray(q.options?.rows) ? q.options.rows : [];
    return rows.length > 0 && answers.length >= rows.length && answers.slice().sort().join(',') === (q.correctKeys || []).slice().sort().join(',');
  }

  if (type === 'scenario') {
    const parts = Array.isArray(q.options?.parts) ? q.options.parts : [];
    const numericParts = parts.filter(part => String(part.responseType || 'NUMERIC').toUpperCase() === 'NUMERIC');
    if (!numericParts.length) return false;
    const byPart = new Map(answers.map(item => {
      const [partId, ...rest] = String(item).split(':');
      return [partId, rest.join(':')];
    }));
    return numericParts.every(part => {
      const value = Number(byPart.get(part.id));
      const answer = Number(part.answer);
      const tolerance = Number(part.tolerance || 0);
      return Number.isFinite(value) && Number.isFinite(answer) && Math.abs(value - answer) <= tolerance;
    });
  }

  const studentKeys = answers.slice().sort().join(',');
  const correctKeys = (q.correctKeys || []).slice().sort().join(',');
  return studentKeys && studentKeys === correctKeys;
}

function openAttemptReview(examId, attemptId) {
  const exam = getExams().find(e => e.id === examId);
  const attempt = (gradeAttemptCache[examId] || []).find(item => item.id === attemptId);
  if (!exam || !attempt) {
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
    const badge = !answered
      ? '<span class="badge badge-grey">Skipped</span>'
      : type === 'written'
      ? '<span class="badge badge-amber">For review</span>'
      : correct
      ? '<span class="badge badge-green badge-dot">Correct</span>'
      : '<span class="badge badge-red badge-dot">Incorrect</span>';
    const options = type === 'true_false' ? { TRUE:'True', FALSE:'False' } : answerOptionEntries(q.options || {});
    const optionsHTML = type === 'written'
      ? `<div class="answer-review-written">
          <strong>Student response</strong>
          <span>${answered ? escapeHTML(studentKeys[0]) : 'No answer written.'}</span>
        </div>`
      : Object.entries(options).map(([key, text]) => {
      const picked = studentKeys.includes(key);
      const right = correctKeys.includes(key);
      const optionClass = right ? 'correct' : picked ? 'picked' : '';
      return `<div class="answer-review-option ${optionClass}">
        <strong class="answer-option-key">${escapeHTML(key)}</strong>
        <span class="answer-option-text">${escapeHTML(text)}</span>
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
      ? `<div class="answer-remark"><strong class="answer-remark-label">Teacher remark</strong>${q.remark ? escapeHTML(q.remark) : ''}${remarkImageHTML}${remarkVideoHTML}</div>`
      : '';
    return `<div class="answer-review-card">
      <div class="answer-review-head">
        <strong>Question ${index + 1} · ${Number(q.points || 1)} mark${Number(q.points || 1)!==1?'s':''}${type==='multi'?' · Multiple correct':type==='written'?' · Written response':type==='true_false'?' · True/False':''}</strong>
        ${badge}
      </div>
      <div class="answer-review-text">${formatQuestionText(q.text)}</div>
      ${questionImageHTML}
      ${questionContentTablesHTML(q)}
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

function adminReviewVideoHTML(value) {
  if (/^data:video\/(mp4|webm|ogg);base64,/i.test(value)) {
    return `<video class="answer-video-player" controls src="${escapeHTML(value)}"></video>`;
  }
  return `<a class="answer-video-link" href="${escapeHTML(value)}" target="_blank" rel="noopener">Open video explanation</a>`;
}

function answerOptionEntries(options={}) {
  return Object.fromEntries(Object.entries(options || {}).filter(([key]) => !String(key).startsWith('__')));
}

function questionContentTablesHTML(question={}) {
  const tables = Array.isArray(question.options?.__contentTables) ? question.options.__contentTables : [];
  if (!tables.length) return '';
  return `<div class="question-content-tables answer-content-tables">
    ${tables.map(table => {
      const columns = Array.isArray(table.columns) ? table.columns : [];
      const rows = Array.isArray(table.rows) ? table.rows : [];
      return `<div class="question-content-table">
        ${table.caption ? `<div class="question-content-table-caption">${escapeHTML(table.caption)}</div>` : ''}
        <div class="question-content-table-scroll">
          <table>
            <thead><tr>${columns.map(column => `<th>${escapeHTML(column)}</th>`).join('')}</tr></thead>
            <tbody>
              ${rows.map(row => `<tr>${columns.map((_, columnIndex) => `<td>${escapeHTML(Array.isArray(row) ? row[columnIndex] || '' : '')}</td>`).join('')}</tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
    }).join('')}
  </div>`;
}
