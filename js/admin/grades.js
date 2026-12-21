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
  el.innerHTML = getExams().map(e=>`<option value="${escapeAttr(e.id)}">${escapeHTML(e.title)}</option>`).join('');
}

async function loadGradeEntries(exam) {
  if (!exam) return [];
  try {
    if (await window.BrightAPI.isReady()) {
      const result = await window.BrightAPI.listExamAttempts(exam.id);
      const attempts = (result.attempts || []).filter(attempt => ['submitted','auto_submitted'].includes(attempt.status));
      gradeAttemptCache[exam.id] = attempts;
      const submitted = attempts.map(attempt => ({
        id: attempt.id,
        userId: attempt.userId,
        studentName: attempt.studentName,
        studentEmail: attempt.studentEmail,
        sectionName: attempt.sectionName,
        score: attempt.score || 0,
        submittedAt: attempt.submittedAt ? new Date(attempt.submittedAt).toISOString() : '',
        violations: attempt.violations || 0,
        hash: attempt.hash || '',
        answers: attempt.answers || {},
        status: attempt.status,
        markingPending: attempt.markingPending,
        proctorEvents: attempt.proctorEvents || [],
        exam: attempt.exam || exam
      }));
      return submitted.concat((result.missedStudents || []).map(student => ({ status: 'missed', studentName: student.name })));
    }
  } catch(e) {
    console.warn('Using local grade data:', e.message);
  }
  const examSubs = getSubs()[exam.id] || {};
  gradeAttemptCache[exam.id] = Object.values(examSubs).map(sub => ({ ...sub, id: sub.id || `${exam.id}:${sub.userId}`, exam }));
  return gradeAttemptCache[exam.id];
}

async function renderGrades() {
  const page = document.getElementById('page-grades');
  if (!page || getComputedStyle(page).display === 'none') return;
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
  try {
    exam.questions = await loadExamQuestions(exam.id);
  } catch (error) {
    exam.questions = [];
    showToast(error.message || 'Could not load questions for difficulty analysis.', 'error');
  }
  const entries = await loadGradeEntries(exam);
  if (el.value !== examId) return;
  if (!entries.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="table-empty">No submissions for this exam yet.</td></tr>';
    renderScoreChart([], exam);
    return;
  }

  tbody.innerHTML = entries.map(sub=>{
    if (sub.status === 'missed') return `<tr><td><strong>${escapeHTML(sub.studentName)}</strong></td><td>—</td><td><span class="badge badge-amber">Missed</span></td><td>—</td><td>—</td><td>—</td><td>—</td></tr>`;
    const score = sub.score||0;
    const resultLabel = gradeLabelFor(score, sub.exam || exam);
    const gc = resultLabel === 'Pass' ? 'badge-green' : 'badge-red';
    const resultBadge = sub.markingPending
      ? '<span class="badge badge-amber">Awaiting marking</span>'
      : `<span class="badge ${gc} badge-dot">${resultLabel}</span>`;
    const dt = new Date(sub.submittedAt).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
    return `<tr>
      <td><strong>${escapeHTML(sub.studentName || sub.userId)}</strong>${sub.sectionName ? `<div class="exam-date-note">${escapeHTML(sub.sectionName)}</div>` : ''}</td>
      <td><strong>${formatGradeScore(score, sub.exam || exam)}</strong></td>
      <td>${resultBadge}</td>
      <td class="table-muted">${dt}</td>
      <td>${sub.violations>0?`<span class="badge badge-amber">${sub.violations}</span>`:'<span class="badge badge-grey">0</span>'}</td>
      <td><code class="mono-code-muted">${(sub.hash||'').substr(0,16)}…</code></td>
      <td><button class="btn btn-outline btn-sm" onclick="openAttemptReview('${exam.id}','${sub.id}')">Review</button></td>
    </tr>`;
  }).join('');

  renderScoreChart(entries.filter(entry => entry.status !== 'missed'), exam);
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

  if (type === 'table') {
    const tables = q.options?.__contentTables || [];
    const responses = new Map(answers.map(item => {
      const [prefix, tableId, row, column, ...rest] = String(item).split(':');
      return [`${prefix}:${tableId}:${row}:${column}`, rest.join(':')];
    }));
    const cells = tables.flatMap(table => (table.answerCells || []).map(cell => ({ ...cell, tableId: table.id })));
    return cells.length > 0 && cells.every(cell => {
      const value = responses.get(`tc:${cell.tableId}:${cell.row}:${cell.column}`);
      if (value === undefined) return false;
      return cell.type === 'number'
        ? Number.isFinite(Number(value)) && Math.abs(Number(value) - Number(cell.answer)) <= Number(cell.tolerance || 0)
        : value === cell.answer;
    });
  }

  const studentKeys = answers.slice().sort().join(',');
  const correctKeys = (q.correctKeys || []).slice().sort().join(',');
  return studentKeys && studentKeys === correctKeys;
}
