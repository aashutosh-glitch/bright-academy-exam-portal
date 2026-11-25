// ===================== EXAM RUNNER =====================
let activeExam = null, activeAttempt = null, currentQ = 0, answers = {}, violations = 0;
let questionVisitState = {};
let timerInterval = null, autoSaveInterval = null, proctorHeartbeatInterval = null, proctorActive = false;
let saveDebounceTimer = null, saveInFlight = false, pendingBackendSave = false;
let lastBackendHeartbeatAt = 0, heartbeatInFlight = false;
let blurTimer = null, lastVisibilityAt = 0;

async function startExam(examId) {
  const data = getSharedData();
  activeExam = data.exams.find(e => e.id === examId);
  if (!activeExam) return;
  // Check if already submitted
  if (data.submissions[examId] && data.submissions[examId][session.userId]) {
    showToast('You have already submitted this exam.', 'warning'); return;
  }
  currentQ = 0; answers = {}; violations = 0; activeAttempt = null; questionVisitState = {};

  if (await window.BrightAPI.isReady()) {
    try {
      const result = await window.BrightAPI.startAttempt(examId);
      activeExam = {
        ...activeExam,
        ...result.exam,
        reviewEnabled: result.exam.reviewEnabled !== undefined ? result.exam.reviewEnabled : activeExam.reviewEnabled,
        timerEnabled: result.exam.timerEnabled !== false
      };
      activeAttempt = result.attempt;
      answers = activeAttempt.answers || {};
    } catch(e) {
      if (e.status === 403 && /submitted/i.test(e.message)) {
        await syncAttemptsFromApiIfReady();
        renderDashExams(); renderUpcoming(); renderResultsPage();
      }
      showToast(e.message || 'Could not start exam.', 'error');
      return;
    }
  }

  document.getElementById('examModal').style.display = 'flex';
  document.getElementById('examRunnerTitle').textContent = activeExam.title;
  document.getElementById('examRunnerSubject').textContent = activeExam.subject;
  updateViolationUI();
  renderQuestionNav();
  renderQuestion();
  startTimer();
  startAutoSave();
  initProctor();
}

function renderQuestionNav() {
  const nav = document.getElementById('questionNav');
  nav.innerHTML = activeExam.questions.map((q,i) => {
    const status = questionStatus(q);
    return `<button class="q-nav-btn ${status} ${i===currentQ?'current':''}" title="Question ${i+1}: ${status}" onclick="jumpToQuestion(${i})">${i+1}</button>`;
  }).join('');
  renderQuestionNavigatorRows();
}

function renderQuestion() {
  const q = activeExam.questions[currentQ];
  questionVisitState[q.id] = true;
  document.getElementById('questionNumber').textContent = `Question ${currentQ+1} of ${activeExam.questions.length}`;
  const markText = Number(q.points || 1) === 1 ? '1 mark' : `${Number(q.points || 1)} marks`;
  document.getElementById('questionNumber').textContent = `Question ${currentQ+1} of ${activeExam.questions.length} · ${markText}`;
  document.getElementById('questionText').innerHTML = formatQuestionText(q.text);
  const imageWrap = document.getElementById('questionImageWrap');
  if (imageWrap) {
    imageWrap.innerHTML = q.imageData
      ? `<img class="question-asset-image" src="${q.imageData}" alt="Question attachment">`
      : '';
    imageWrap.style.display = q.imageData ? 'block' : 'none';
  }
  renderQuestionContentTables(q);
  document.getElementById('totalCount').textContent = activeExam.questions.length;
  document.getElementById('answeredCount').textContent = Object.keys(answers).filter(k => {
    const a = answers[k]; return Array.isArray(a) ? a.length > 0 : !!a;
  }).length;

  const pct = ((currentQ+1)/activeExam.questions.length*100).toFixed(0);
  document.getElementById('examProgress').style.width = pct+'%';

  const typeHint = document.getElementById('questionTypeHint');
  const qType = normalizeStudentQuestionType(q.type);
  if (qType === 'multi') {
    typeHint.textContent = '★ Select ALL correct answers';
    typeHint.style.display = 'block';
  } else if (qType === 'written') {
    typeHint.textContent = 'Type your answer in the response box';
    typeHint.style.display = 'block';
  } else if (qType === 'true_false') {
    typeHint.textContent = 'Select True or False';
    typeHint.style.display = 'block';
  } else if (qType === 'numeric') {
    typeHint.textContent = 'Enter a numeric answer only';
    typeHint.style.display = 'block';
  } else if (qType === 'matrix') {
    typeHint.textContent = 'Select one answer in each row';
    typeHint.style.display = 'block';
  } else if (qType === 'scenario') {
    typeHint.textContent = 'Complete each answer part in the scenario';
    typeHint.style.display = 'block';
  } else {
    typeHint.style.display = 'none';
  }

  const opts = document.getElementById('optionsList');
  const currentAns = answers[q.id] || (['multi', 'matrix', 'scenario'].includes(qType) ? [] : '');

  if (qType === 'written') {
    opts.innerHTML = `<div class="written-answer-box">
      <label class="written-answer-label" for="writtenAnswer_${q.id}">Your answer</label>
      <textarea id="writtenAnswer_${q.id}" class="written-answer-input" rows="8" maxlength="8000" placeholder="Write your answer here..." oninput="writeAnswer('${q.id}', this.value)">${escapeAttr(currentAns)}</textarea>
      <div class="written-answer-help">Saved with your submission for teacher review.</div>
    </div>`;
  } else if (qType === 'numeric') {
    opts.innerHTML = `<div class="numeric-answer-box">
      <label class="written-answer-label" for="numericAnswer_${q.id}">Your answer</label>
      <input id="numericAnswer_${q.id}" class="numeric-answer-input" type="number" step="any" value="${escapeAttr(currentAns)}" placeholder="Enter number" oninput="writeAnswer('${q.id}', this.value)">
      <div class="written-answer-help">Use numbers only. Do not use commas.</div>
    </div>`;
  } else if (qType === 'matrix') {
    opts.innerHTML = matrixQuestionHTML(q, Array.isArray(currentAns) ? currentAns : []);
  } else if (qType === 'scenario') {
    opts.innerHTML = scenarioQuestionHTML(q, Array.isArray(currentAns) ? currentAns : []);
  } else {
    const options = qType === 'true_false'
      ? { TRUE: 'True', FALSE: 'False' }
      : answerOptionEntries(q.options || {});
    opts.innerHTML = Object.entries(options).map(([key, text]) => {
    const isSelected = qType === 'multi'
      ? (currentAns.includes(key))
      : (currentAns === key);
    return `<div class="option-item ${isSelected?'selected':''}" onclick="selectAnswer('${q.id}','${key}',this,'${qType}')">
      <div class="option-key">${key}</div>
      <div class="option-text">${text}</div>
      ${qType==='multi' ? `<div class="option-check-wrap"><input type="checkbox" class="option-check" ${isSelected?'checked':''} readonly onclick="return false"></div>` : ''}
    </div>`;
    }).join('');
  }

  document.getElementById('prevBtn').disabled = currentQ === 0;
  document.getElementById('nextBtn').textContent = currentQ === activeExam.questions.length-1 ? 'Review & Submit' : 'Next →';
  renderQuestionNav();
}

function answerComplete(qId) {
  const question = activeExam?.questions?.find(q => q.id === qId);
  const ans = answers[qId];
  if (normalizeStudentQuestionType(question?.type) === 'matrix') {
    const rows = Array.isArray(question?.options?.rows) ? question.options.rows : [];
    return Array.isArray(ans) && rows.length > 0 && ans.length >= rows.length;
  }
  if (normalizeStudentQuestionType(question?.type) === 'scenario') {
    const parts = Array.isArray(question?.options?.parts) ? question.options.parts : [];
    const answeredParts = new Set(Array.isArray(ans) ? ans.map(item => String(item).split(':')[0]) : []);
    return parts.length > 0 && parts.every(part => answeredParts.has(part.id));
  }
  return Array.isArray(ans) ? ans.length > 0 : Boolean(ans);
}

function questionStatus(question) {
  if (answerComplete(question.id)) return 'complete';
  return questionVisitState[question.id] ? 'incomplete' : 'unseen';
}

function selectAnswer(qId, key, el, type) {
  const q = activeExam.questions.find(q => q.id === qId);
  if (type === 'multi') {
    if (!answers[qId]) answers[qId] = [];
    const idx = answers[qId].indexOf(key);
    if (idx > -1) answers[qId].splice(idx, 1);
    else answers[qId].push(key);
  } else {
    answers[qId] = key;
  }
  renderQuestion();
  queueBackendSave();
  updateProctorSession();
}

function writeAnswer(qId, value) {
  answers[qId] = value.trim() ? value : '';
  renderQuestionNav();
  queueBackendSave();
  updateProctorSession();
}

function normalizeStudentQuestionType(type) {
  const value = String(type || 'single').toLowerCase();
  return value === 'true-false' ? 'true_false' : value;
}

function answerOptionEntries(options={}) {
  return Object.fromEntries(Object.entries(options || {}).filter(([key]) => !String(key).startsWith('__')));
}

function questionContentTables(question={}) {
  return Array.isArray(question.options?.__contentTables) ? question.options.__contentTables : [];
}

function questionContentTablesHTML(question={}) {
  const tables = questionContentTables(question);
  if (!tables.length) return '';
  return `<div class="question-content-tables">
    ${tables.map((table, index) => {
      const columns = Array.isArray(table.columns) && table.columns.length ? table.columns : [];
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

function renderQuestionContentTables(question={}) {
  const anchor = document.getElementById('questionImageWrap') || document.getElementById('questionText');
  if (!anchor) return;
  let wrap = document.getElementById('questionContentTablesWrap');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'questionContentTablesWrap';
    wrap.className = 'question-content-tables-wrap';
    anchor.insertAdjacentElement('afterend', wrap);
  }
  const html = questionContentTablesHTML(question);
  wrap.innerHTML = html;
  wrap.style.display = html ? 'block' : 'none';
}

function matrixQuestionHTML(question, selected=[]) {
  const rows = Array.isArray(question.options?.rows) ? question.options.rows : [];
  const columns = Array.isArray(question.options?.columns) ? question.options.columns : [];
  const selectedByRow = new Map(selected.map(item => String(item).split(':')).filter(parts => parts.length >= 2).map(([rowId, columnId]) => [rowId, columnId]));
  return `<div class="matrix-answer-box">
    <table class="matrix-answer-table">
      <thead>
        <tr>
          <th></th>
          ${columns.map(column => `<th>${escapeHTML(column.label)}</th>`).join('')}
        </tr>
      </thead>
      <tbody>
        ${rows.map(row => `<tr>
          <td>${escapeHTML(row.text)}</td>
          ${columns.map(column => {
            const checked = selectedByRow.get(row.id) === column.id;
            return `<td><label class="matrix-radio-cell">
              <input type="radio" name="matrix_${question.id}_${row.id}" value="${escapeAttr(column.id)}" ${checked ? 'checked' : ''} onchange="selectMatrixAnswer('${question.id}','${row.id}','${column.id}')">
            </label></td>`;
          }).join('')}
        </tr>`).join('')}
      </tbody>
    </table>
  </div>`;
}

function scenarioQuestionHTML(question, selected=[]) {
  const parts = Array.isArray(question.options?.parts) ? question.options.parts : [];
  const values = new Map(selected.map(item => {
    const [partId, ...rest] = String(item).split(':');
    return [partId, rest.join(':')];
  }));
  return `<div class="scenario-answer-box">
    ${parts.map((part, index) => {
      const type = String(part.responseType || 'NUMERIC').toUpperCase();
      const value = values.get(part.id) || '';
      return `<div class="scenario-answer-part">
        <div class="scenario-answer-meta">Part ${index + 1} · ${Number(part.points || 1)} mark${Number(part.points || 1)!==1?'s':''}</div>
        <label class="written-answer-label" for="scenario_${question.id}_${part.id}">${escapeHTML(part.prompt)}</label>
        ${type === 'WRITTEN'
          ? `<textarea id="scenario_${question.id}_${part.id}" class="written-answer-input" rows="5" maxlength="8000" oninput="writeScenarioAnswer('${question.id}','${part.id}',this.value)">${escapeHTML(value)}</textarea>`
          : `<input id="scenario_${question.id}_${part.id}" class="numeric-answer-input" type="number" step="any" value="${escapeAttr(value)}" placeholder="Enter number" oninput="writeScenarioAnswer('${question.id}','${part.id}',this.value)">`}
      </div>`;
    }).join('')}
  </div>`;
}

function selectMatrixAnswer(qId, rowId, columnId) {
  const current = Array.isArray(answers[qId]) ? answers[qId] : [];
  answers[qId] = current.filter(item => !String(item).startsWith(`${rowId}:`));
  answers[qId].push(`${rowId}:${columnId}`);
  renderQuestionNav();
  queueBackendSave();
  updateProctorSession();
}

function writeScenarioAnswer(qId, partId, value) {
  const current = Array.isArray(answers[qId]) ? answers[qId] : [];
  answers[qId] = current.filter(item => !String(item).startsWith(`${partId}:`));
  if (String(value || '').trim()) answers[qId].push(`${partId}:${String(value).trim()}`);
  renderQuestionNav();
  queueBackendSave();
  updateProctorSession();
}

function nextQuestion() {
  if (currentQ < activeExam.questions.length-1) {
    currentQ++;
    renderQuestion();
    updateProctorSession();
    return;
  }
  confirmSubmit();
}
function prevQuestion() { if (currentQ > 0) { currentQ--; renderQuestion(); updateProctorSession(); } }
function jumpToQuestion(i) { currentQ = i; renderQuestion(); updateProctorSession(); }

function openQuestionNavigator() {
  renderQuestionNavigatorRows();
  document.getElementById('questionNavigatorModal').style.display = 'flex';
}

function closeQuestionNavigator() {
  document.getElementById('questionNavigatorModal').style.display = 'none';
}

function jumpFromNavigator(index) {
  closeQuestionNavigator();
  jumpToQuestion(index);
}

function renderQuestionNavigatorRows() {
  const body = document.getElementById('questionNavigatorRows');
  if (!body || !activeExam) return;
  body.innerHTML = activeExam.questions.map((q, index) => {
    const status = questionStatus(q);
    const statusLabel = status === 'complete' ? 'Complete' : status === 'incomplete' ? 'Incomplete' : 'Unseen';
    const markText = Number(q.points || 1) === 1 ? '1 mark' : `${Number(q.points || 1)} marks`;
    return `<tr class="${index === currentQ ? 'current' : ''}" onclick="jumpFromNavigator(${index})">
      <td>Question ${index + 1}</td>
      <td><span class="navigator-status ${status}">${statusLabel}</span></td>
      <td>${markText}</td>
      <td><button class="btn btn-ghost btn-sm" type="button">Go</button></td>
    </tr>`;
  }).join('');
}
