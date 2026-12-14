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
  const selected = el.value;
  const exams = getExams();
  el.replaceChildren(...exams.map(exam => new Option(exam.title, exam.id)));
  if (exams.some(exam => exam.id === selected)) el.value = selected;
}

async function loadGradeEntries(exam) {
  if (!exam) return [];
  if (await window.BrightAPI.isReady()) {
    const result = await window.BrightAPI.listExamAttempts(exam.id, { includeAnswers: true });
    const attempts = (result.attempts || []).filter(attempt => ['submitted','auto_submitted'].includes(attempt.status));
    gradeAttemptCache[exam.id] = attempts;
    const submitted = attempts.map(attempt => ({
      id: attempt.id,
      userId: attempt.userId,
      studentName: attempt.studentName,
      studentEmail: attempt.studentEmail,
      rollNumber: attempt.rollNumber,
      className: attempt.className,
      score: attempt.score,
      submittedAt: attempt.submittedAt ? new Date(attempt.submittedAt).toISOString() : '',
      violations: attempt.violations || 0,
      answers: attempt.answers || {},
      status: attempt.status,
      proctorEvents: attempt.proctorEvents || [],
      exam: attempt.exam || exam
    }));
    return submitted.concat((result.missedStudents || []).map(student => ({ status: 'missed', studentName: student.name, rollNumber: student.rollNumber, className: student.className })));
  }
  const examSubs = getSubs()[exam.id] || {};
  gradeAttemptCache[exam.id] = Object.values(examSubs).map(sub => ({ ...sub, id: sub.id || `${exam.id}:${sub.userId}`, exam }));
  return gradeAttemptCache[exam.id];
}

function renderGradeMetrics(entries) {
  const submitted = entries?.filter(entry => entry.status !== 'missed') || [];
  const graded = submitted.filter(entry => Number.isFinite(entry.score));
  const passCount = graded.filter(entry => gradeLabelFor(entry.score, entry.exam) === 'Pass').length;
  const average = graded.reduce((sum, entry) => sum + entry.score, 0);
  const values = {
    gradeSubmitted: entries ? submitted.length : '—',
    gradePassRate: graded.length ? `${Math.round(passCount / graded.length * 100)}%` : '—',
    gradeAverage: graded.length ? `${(average / graded.length).toFixed(1)}%` : '—',
    gradeAbsent: entries ? entries.length - submitted.length : '—'
  };
  for (const [id, value] of Object.entries(values)) {
    const field = document.getElementById(id);
    if (field) field.textContent = value;
  }
}

let gradeExamRequest = 0;
let gradeExportResults = null;

const gradeCSVValue = {
  name: ['Student name', row => row.studentName || row.userId],
  roll: ['Roll no.', row => row.rollNumber],
  class: ['Grade / class', row => row.className],
  marks: ['Marks earned', row => row.score == null ? '' : gradeEarnedMarks(row.score, row.exam)],
  total: ['Total marks', row => gradeTotalMarks(row.exam)],
  score: ['Score (%)', row => row.score == null ? '' : Number(row.score)],
  result: ['Result', row => studentExamResultStatus(row)[0]],
  submitted: ['Submitted', row => row.submittedAt],
  violations: ['Violations', row => row.violations]
};

function gradeResultsCSV(rows, selectedColumns) {
  const columns = Object.entries(gradeCSVValue).filter(([key]) => selectedColumns.includes(key)).map(([, column]) => column);
  if (!columns.length) return '';
  const records = [columns.map(([heading]) => heading), ...rows.map(row => columns.map(([, value]) => value(row)))];
  return records.map(record => record.map(value => {
    let text = String(value ?? '');
    // Treat spreadsheet formula prefixes in text fields as literal text.
    if (typeof value === 'string' && /^[\s]*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
}

function exportGradeResults(form) {
  if (!gradeExportResults) return;
  const { entries, title } = gradeExportResults;
  const csv = gradeResultsCSV(entries, new FormData(form).getAll('columns'));
  if (!csv) {
    showToast('Select at least one column to export.', 'warning');
    return;
  }
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = (title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'exam') + '-results.csv';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function renderGrades() {
  const page = document.getElementById('page-grades');
  if (!page || getComputedStyle(page).display === 'none' ||
      document.getElementById('gradeExamView')?.classList.contains('is-hidden')) return;
  const el = document.getElementById('gradeExamSelect');
  const tbody = document.getElementById('gradeRows');
  if (!el || !tbody) return;
  const version = ++gradeExamRequest;
  const exportOptions = document.getElementById('gradeExportOptions');
  gradeExportResults = null;
  if (exportOptions) exportOptions.hidden = true;
  const exam = getExams().find(item => item.id === el.value);
  renderGradeMetrics(null);
  renderScoreChart([], null);
  if (!exam) {
    tbody.innerHTML = '<tr><td colspan="7" class="table-empty">No exams are available to review.</td></tr>';
    return;
  }

  tbody.innerHTML = '<tr><td colspan="7" class="table-empty">Loading exam results…</td></tr>';
  const [results, questions] = await Promise.allSettled([loadGradeEntries(exam), loadExamQuestions(exam.id)]);
  if (version !== gradeExamRequest || el.value !== exam.id) return;
  if (results.status === 'rejected') {
    tbody.innerHTML = `<tr><td colspan="7" class="table-empty"><p>${escapeHTML(results.reason?.message || 'Could not load exam results.')}</p>
      <button class="btn btn-outline btn-sm" type="button" onclick="renderGrades()">Retry</button></td></tr>`;
    return;
  }
  const available = results.value;
  const classSelect = document.getElementById('gradeClassSelect');
  let selectedClass = '';
  if (classSelect) {
    const classes = [...new Set(available.map(entry => entry.className).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    selectedClass = classes.includes(classSelect.value) ? classSelect.value : '';
    classSelect.replaceChildren(new Option('All classes', ''), ...classes.map(name => new Option(name, name)));
    classSelect.value = selectedClass;
  }
  const entries = available.filter(entry => !selectedClass || entry.className === selectedClass)
    .sort((a, b) => compareStudentRollNumbers({ ...a, name: a.studentName }, { ...b, name: b.studentName }));
  renderGradeMetrics(entries);
  if (!entries.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="table-empty">No submissions or absences recorded for this exam.</td></tr>';
    return;
  }

  const resultsForDisplay = entries.map(entry => ({
    ...entry, status: entry.status === 'missed' ? 'MISSED' : 'SUBMITTED', exam: entry.exam || exam
  }));
  gradeExportResults = { entries: resultsForDisplay, title: [exam.title, selectedClass].filter(Boolean).join(' ') };
  if (exportOptions) exportOptions.hidden = false;
  tbody.innerHTML = resultsForDisplay.map(entry => `<tr>
    <td>${escapeHTML(entry.rollNumber || '—')}</td>
    <td><strong>${escapeHTML(entry.studentName || entry.userId)}</strong>
      ${entry.className ? `<div class="grade-note">${escapeHTML(entry.className)}</div>` : ''}
    </td>
    ${gradeResultCells(entry)}
  </tr>`).join('');

  renderScoreChart(entries.filter(entry => entry.status !== 'missed'), {
    ...exam, questions: questions.status === 'fulfilled' ? questions.value : []
  });
  if (questions.status === 'rejected') {
    const chart = document.getElementById('hardQList');
    if (chart) chart.textContent = 'Question analysis could not be loaded.';
  }
}

function renderScoreChart(entries, exam) {
  const dist = document.getElementById('scoreDist');
  const hardQ = document.getElementById('hardQList');
  if (!dist) return;

  const scores = entries.map(entry => entry.score).filter(Number.isFinite);
  const average = scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : 0;
  const passed = scores.filter(score => gradeLabelFor(score, exam) === 'Pass').length;
  const distributionSummary = document.getElementById('scoreDistSummary');
  if (distributionSummary) {
    distributionSummary.textContent = scores.length
      ? `${average.toFixed(1)}% average · ${Math.round(passed / scores.length * 100)}% pass rate` : '';
  }
  dist.innerHTML = scores.length ? [80, 60, 40, 20, 0].map(min => {
    const max = min + 20;
    const count = scores.filter(score => score >= min && (max === 100 || score < max)).length;
    return `<div class="score-bar-row">
      <span class="score-bar-label">${min}–${max === 100 ? '' : '&lt;'}${max}%</span>
      <div class="score-bar-track" aria-hidden="true"><div class="score-bar-fill" data-width="${count / scores.length * 100}"></div></div>
      <span class="score-bar-n">${count}</span>
    </div>`;
  }).join('') : '<p class="empty-chart-note">No graded scores yet.</p>';
  dist.querySelectorAll('[data-width]').forEach(bar => {
    bar.style.width = `${Number(bar.dataset.width)}%`;
  });

  if (hardQ && entries.length && exam?.questions.length) {
    const questionStats = exam.questions.map((q, index) => questionDifficultyStats(q, entries, index));
    const autoStats = questionStats
      .filter(stat => !stat.manual && stat.attempted > 0)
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
  const manual = type === 'written' || (type === 'scenario' && (question.options?.parts || []).some(part => String(part.responseType).toUpperCase() === 'WRITTEN'));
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
    if (!parts.length) return false;
    const byPart = new Map(answers.map(item => {
      const [partId, ...rest] = String(item).split(':');
      return [partId, rest.join(':')];
    }));
    return parts.every(part => {
      const response = byPart.get(part.id);
      if (response == null || response === '') return false;
      const responseType = String(part.responseType || 'NUMERIC').toUpperCase();
      if (['SINGLE', 'MULTI'].includes(responseType)) {
        return response.split(',').sort().join(',') === (part.correctChoices || []).slice().sort().join(',');
      }
      const value = Number(response);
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

let gradeStudentMatches = [];
let gradeStudentSearchVersion = 0;
let gradeStudentSearchTimer;
let gradeStudentResultVersion = 0;

function setGradeView(view) {
  document.getElementById('gradeExamView').classList.toggle('is-hidden', view !== 'exam');
  document.getElementById('gradeStudentView').classList.toggle('is-hidden', view === 'exam');
  document.querySelectorAll('[data-grade-view]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.gradeView === view));
  });
  if (view === 'exam') return renderGrades();

  return searchGradeStudents();
}

function scheduleGradeStudentSearch() {
  clearTimeout(gradeStudentSearchTimer);
  gradeStudentSearchVersion++;
  gradeStudentSearchTimer = setTimeout(() => searchGradeStudents(false), 250);
}

async function searchGradeStudents(openSingleMatch = true) {
  clearTimeout(gradeStudentSearchTimer);
  const version = ++gradeStudentSearchVersion;
  const status = document.getElementById('gradeStudentStatus');
  const matches = document.getElementById('gradeStudentMatches');
  const query = document.getElementById('gradeStudentSearch').value.trim();
  gradeStudentMatches = [];
  matches.replaceChildren();
  renderGradeStudent('');
  if (!query) {
    status.textContent = 'Enter a student name or email to search.';
    return;
  }
  status.textContent = 'Searching students…';
  try {
    const { users } = await window.BrightAPI.listUsers({
      role: 'STUDENT',
      q: query,
      limit: 50
    });
    if (version !== gradeStudentSearchVersion) return;
    users.sort((a, b) => compareStudentRollNumbers({ ...a.profile, name: a.name }, { ...b.profile, name: b.name }));
    gradeStudentMatches = users;
    matches.innerHTML = users.map(student => {
      const profile = student.profile || {};
      const context = [profile.rollNumber && `Roll no. ${profile.rollNumber}`, profile.className, profile.studentSectionName || profile.section].filter(Boolean).join(' · ');
      return `<li><button type="button" data-grade-student="${escapeAttr(student.id)}">
        <span class="grade-student-details">
          <strong>${escapeHTML(student.name || student.email)}</strong>
          <span class="grade-note">${escapeHTML(student.email || '')}</span>
          ${context ? `<span class="grade-note">${escapeHTML(context)}</span>` : ''}
        </span>
        <span class="grade-student-arrow" aria-hidden="true">→</span>
      </button></li>`;
    }).join('');
    status.textContent = users.length === 50 ? 'Showing the first 50 matches. Type more to narrow the list.'
      : users.length ? `${users.length} student${users.length === 1 ? '' : 's'} found.` : 'No students match your search.';
    if (openSingleMatch && users.length === 1) renderGradeStudent(users[0].id);
  } catch (error) {
    if (version === gradeStudentSearchVersion) status.textContent = error.message || 'Could not search students.';
  }
}

function studentExamResultStatus(result) {
  if (result.status === 'MISSED') return ['Absent', 'badge-amber'];
  if (['SUBMITTED', 'AUTO_SUBMITTED'].includes(result.status)) {
    if (result.score == null) return ['Awaiting grade', 'badge-grey'];
    const label = gradeLabelFor(result.score, result.exam);
    return [label, label === 'Pass' ? 'badge-green' : 'badge-red'];
  }
  if (result.status === 'VOIDED') return ['Voided', 'badge-grey'];
  if (result.status === 'EXPIRED') return ['Expired', 'badge-amber'];
  return ['In progress', 'badge-grey'];
}

function gradeResultCells(result) {
  const [label, badge] = studentExamResultStatus(result);
  const submitted = ['SUBMITTED', 'AUTO_SUBMITTED'].includes(result.status);
  const date = result.submittedAt ? new Date(result.submittedAt).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
  }) : '—';
  const violations = result.violations ?? result.violationCount;
  return `
    <td><strong>${submitted && result.score != null ? formatGradeScore(result.score, result.exam) : '—'}</strong></td>
    <td><span class="badge ${badge} badge-dot">${label}</span></td>
    <td class="table-muted">${escapeHTML(date)}</td>
    <td>${submitted && Number.isFinite(violations) ? `<span class="badge ${violations > 0 ? 'badge-amber' : 'badge-grey'}">${violations}</span>` : '—'}</td>
    <td>${submitted && result.id ? `<button class="btn btn-outline btn-sm" type="button" data-exam-id="${escapeAttr(result.exam.id)}" data-attempt-id="${escapeAttr(result.id)}" onclick="openAttemptReview(this.dataset.examId, this.dataset.attemptId)">Review</button>` : '—'}</td>`;
}

function gradeStudentProgressHTML(results) {
  const graded = results.filter(result =>
    ['SUBMITTED', 'AUTO_SUBMITTED'].includes(result.status) && Number.isFinite(result.score)
  ).sort((a, b) => new Date(a.submittedAt || a.exam.endAt) - new Date(b.submittedAt || b.exam.endAt));
  if (!graded.length) return `<section class="grade-progress card-section-body" aria-label="Score over time">
    <h3 class="section-title">Score over time</h3>
    <p class="grade-note">No graded exams yet.</p>
  </section>`;

  const recent = graded.slice(-10);
  const latest = recent.at(-1);
  const previous = recent.at(-2);
  const formatScore = score => Number(score.toFixed(1));
  const latestScore = formatScore(latest.score);
  const previousScore = previous ? formatScore(previous.score) : null;
  const change = previous ? formatScore(latestScore - previousScore) : 0;
  const summary = previous
    ? `Latest ${latestScore}% · Previous ${previousScore}% · ${change === 0 ? 'No change' :
      `${change > 0 ? 'Up' : 'Down'} ${Math.abs(change)} percentage ${Math.abs(change) === 1 ? 'point' : 'points'}`}`
    : `Latest ${latestScore}%`;
  const points = recent.map((result, index) => {
    const x = (index + 0.5) / recent.length * 100;
    const y = 100 - Math.min(100, Math.max(0, result.score));
    const date = result.submittedAt ? new Date(result.submittedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    const subject = result.exam.subjectName || result.exam.title;
    return { x, y, subject, label: [result.exam.title, subject !== result.exam.title && subject, date, `${formatScore(result.score)}%`].filter(Boolean).join(' · ') };
  });
  return `<section class="grade-progress card-section-body" aria-label="Score over time">
    <h3 class="section-title">Score over time</h3>
    <p class="grade-note">${summary}</p>
    <div class="grade-progress-scroll">
    <div class="grade-progress-chart" style="--grade-point-count:${points.length}">
      <div class="grade-progress-scale" aria-hidden="true"><span>100%</span><span>50%</span><span>0%</span></div>
      <div class="grade-progress-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 0H100 M0 50H100 M0 100H100" class="grade-progress-grid" vector-effect="non-scaling-stroke"/>
          <polyline points="${points.map(point => `${point.x},${point.y}`).join(' ')}" class="grade-progress-line" vector-effect="non-scaling-stroke"/>
        </svg>
        ${points.map(point => `<button type="button" class="grade-progress-point" style="left:${point.x}%;top:${point.y}%"
          aria-label="${escapeAttr(point.label)}" title="${escapeAttr(point.label)}"
          onfocus="showGradeProgressPoint(this)" onpointerenter="showGradeProgressPoint(this)" onclick="showGradeProgressPoint(this)"></button>`).join('')}
      </div>
      <div class="grade-progress-labels" aria-hidden="true">
        ${points.map(point => `<span title="${escapeAttr(point.subject)}">${escapeHTML(point.subject)}</span>`).join('')}
      </div>
    </div>
    </div>
    <div class="grade-progress-caption">
      <p class="grade-note">${graded.length > recent.length ? 'Last 10 graded exams' : 'Graded exams'}${recent.length > 1 ? ' · Oldest to newest' : ''}</p>
      <p class="grade-note" data-grade-point-detail>${escapeHTML(points.at(-1).label)}</p>
    </div>
  </section>`;
}

function showGradeProgressPoint(button) {
  button.closest('.grade-progress').querySelector('[data-grade-point-detail]').textContent = button.getAttribute('aria-label');
}

async function renderGradeStudent(studentId) {
  const version = ++gradeStudentResultVersion;
  const container = document.getElementById('gradeStudentResult');
  const student = gradeStudentMatches.find(item => item.id === studentId);
  document.querySelectorAll('[data-grade-student]').forEach(button => {
    button.setAttribute('aria-current', String(button.dataset.gradeStudent === studentId));
  });
  if (!student) {
    container.innerHTML = '<p class="grade-placeholder">Select a student to see their profile and exam history.</p>';
    return;
  }
  const profile = student.profile || {};
  const details = [student.email, profile.className, profile.studentSectionName || profile.section, profile.rollNumber && `Roll no. ${profile.rollNumber}`].filter(Boolean);
  container.innerHTML = `<header class="card-section-head grade-profile-heading">
    <h2 class="grade-profile-title">${escapeHTML(student.name)}</h2>
    <p class="grade-note">${details.map(escapeHTML).join(' · ')}</p>
  </header>
  <div data-grade-history aria-live="polite"><p class="grade-placeholder">Loading exam results…</p></div>`;
  const history = container.querySelector('[data-grade-history]');
  const message = history.firstElementChild;
  try {
    const { results } = await window.BrightAPI.getStudentExamResults(studentId);
    if (version !== gradeStudentResultVersion) return;
    if (!results.length) {
      history.innerHTML = `${gradeStudentProgressHTML(results)}<p class="grade-placeholder">No exam attempts or absences recorded.</p>`;
      return;
    }
    history.innerHTML = `${gradeStudentProgressHTML(results)}<div class="grade-results-scroll" tabindex="0" role="region" aria-label="Student exam history"><table class="data-table" aria-label="Student exam history">
      <thead><tr><th>Exam</th><th>Score</th><th>Status</th><th>Submitted</th><th>Violations</th><th>Actions</th></tr></thead>
      <tbody>${results.map(result => `<tr>
        <td><strong>${escapeHTML(result.exam.title)}</strong>
          ${result.exam.subjectName ? `<div class="grade-note">${escapeHTML(result.exam.subjectName)}</div>` : ''}
        </td>
        ${gradeResultCells(result)}
      </tr>`).join('')}</tbody>
    </table></div>`;
  } catch (error) {
    if (version === gradeStudentResultVersion) message.textContent = error.message || 'Could not load exam results.';
  }
}
