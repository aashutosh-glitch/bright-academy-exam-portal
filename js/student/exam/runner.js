let scenarioGroupIndex = 0;

function scenarioGroupCount(question) {
  const parts = question.options?.parts;
  return normalizeStudentQuestionType(question.type) === 'scenario' && parts?.length > 1 &&
    parts.every(part => ['SINGLE', 'MULTI'].includes(String(part.responseType).toUpperCase()))
    ? parts.length : 0;
}

function renderQuestionNav() {
  renderQuestionNavigatorRows();
}

function questionOptionHTML(key, text, selected, type, label=key) {
  return `<div class="option-item${selected ? ' selected' : ''}" role="button" tabindex="0" aria-pressed="${selected}" data-option-key="${escapeAttr(key)}">
    <div class="option-key">${escapeHTML(label)}</div>
    <div class="option-text">${formatQuestionText(text)}</div>
    ${type === 'multi' ? `<div class="option-check-wrap" aria-hidden="true"><input type="checkbox" class="option-check" ${selected ? 'checked' : ''} tabindex="-1" readonly></div>` : ''}
  </div>`;
}

function renderQuestion() {
  const q = activeExam.questions[currentQ];
  const groupCount = scenarioGroupCount(q);
  const section = examSectionAt(activeExam.questions, currentQ);
  const groups = examQuestionGroups(activeExam.questions);
  const groupIndex = groups.findIndex(group => currentQ <= group.end);
  const group = groups[groupIndex];
  const tasks = activeExam.questions.slice(group.start, group.end + 1);
  const points = Number(tasks.reduce((sum, task) => sum + Number(task.points || 1), 0).toFixed(2));
  const markText = points === 1 ? '1 mark' : `${points} marks`;
  const caseBackground = document.getElementById('examCaseBackground');
  const caseTasks = document.getElementById('examCaseTasks');
  if (caseBackground && caseTasks) {
    caseBackground.closest('.exam-question-area')?.classList.toggle('exam-case-layout', Boolean(group.caseId));
    caseBackground.classList.toggle('is-hidden', !group.caseId);
    caseTasks.classList.toggle('is-hidden', !group.caseId);
    if (group.caseId) {
      const first = tasks[0];
      if (caseBackground.dataset.caseId !== group.caseId) {
        caseBackground.dataset.caseId = group.caseId;
        const references = questionContentTables(first).filter(table => table.reference ?? !table.answerCells?.length);
        caseBackground.innerHTML = `<h2>${formatQuestionText(first.options.__caseTitle || 'Case question')}</h2>
          <details ${window.matchMedia?.('(min-width: 900px)').matches ? 'open' : ''}><summary>Background</summary>
          <div>${formatQuestionText(first.options.__caseBackground || '')}</div>
          ${first.options.__caseImage ? `<img class="question-asset-image" src="${escapeAttr(first.options.__caseImage)}" alt="Case background attachment">` : ''}
          ${tableFollowUpHTML(first.options.__caseImageFollowUp)}
          ${questionContentTablesHTML({ ...first, type: 'written', options: { __contentTables: references } })}
          </details>`;
      }
      caseTasks.innerHTML = tasks.map((task, index) =>
        `<button class="btn btn-outline btn-sm" type="button" data-task-index="${group.start + index}" ${currentQ === group.start + index ? 'aria-current="step"' : ''}>Task ${index + 1} · ${Number(task.points || 1)} mark${Number(task.points || 1) === 1 ? '' : 's'}</button>`
      ).join('');
      caseTasks.onclick = event => {
        const button = event.target.closest('[data-task-index]');
        if (!button) return;
        const taskIndex = Number(button.dataset.taskIndex);
        jumpToQuestion(taskIndex);
        caseTasks.querySelector('[aria-current="step"]')?.focus({ preventScroll: true });
      };
    }
  }
  const sectionEl = document.getElementById('examSection');
  if (sectionEl) {
    sectionEl.textContent = section ? `Section ${section}` : '';
    sectionEl.classList.toggle('is-hidden', !section);
  }
  const taskPosition = document.getElementById('examTaskPosition');
  taskPosition.textContent = group.caseId ? `Task ${currentQ - group.start + 1} of ${tasks.length}` : '';
  taskPosition.classList.toggle('is-hidden', !group.caseId);
  document.getElementById('questionNumber').textContent = `Question ${groupIndex + 1} of ${groups.length}`;
  document.getElementById('examQuestionMarks').textContent = markText;
  document.getElementById('questionBackground')?.classList.toggle('is-hidden', section !== 'B' || Boolean(group.caseId));
  document.getElementById('questionText').innerHTML = formatQuestionText(q.text);
  const imageWrap = document.getElementById('questionImageWrap');
  if (imageWrap) {
    const image = q.imageData ? `<img class="question-asset-image" src="${escapeAttr(q.imageData)}" alt="Question attachment">` : '';
    imageWrap.innerHTML = image + tableFollowUpHTML(q.options?.__imageFollowUpText);
    imageWrap.classList.toggle('is-hidden', !imageWrap.innerHTML);
    imageWrap.style.display = imageWrap.innerHTML ? 'block' : 'none';
  }
  const questionForTables = group.caseId && currentQ === group.start
    ? { ...q, options: { ...q.options, __contentTables: questionContentTables(q).filter(table => !(table.reference ?? !table.answerCells?.length)) } }
    : q;
  renderQuestionContentTables(questionForTables);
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
    typeHint.textContent = groupCount ? `Answer group ${scenarioGroupIndex + 1} of ${groupCount}` : 'Complete each answer group';
    typeHint.style.display = 'block';
  } else if (qType === 'table') {
    typeHint.textContent = 'Complete each answer cell in the table';
    typeHint.style.display = 'block';
  } else {
    typeHint.style.display = 'none';
  }

  const opts = document.getElementById('optionsList');
  const currentAns = answers[q.id] || (['multi', 'matrix', 'scenario', 'table'].includes(qType) ? [] : '');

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
    opts.innerHTML = scenarioQuestionHTML(q, Array.isArray(currentAns) ? currentAns : [], groupCount ? scenarioGroupIndex : null);
  } else if (qType === 'table') {
    opts.innerHTML = '';
  } else {
    const options = qType === 'true_false'
      ? { TRUE: 'True', FALSE: 'False' }
      : answerOptionEntries(q.options || {});
    opts.innerHTML = Object.entries(options).map(([key, text]) =>
      questionOptionHTML(key, text, qType === 'multi' ? currentAns.includes(key) : currentAns === key, qType, questionOptionLabel(key, q.options))
    ).join('');
  }
  opts.querySelectorAll('[data-option-key]').forEach((option, index) => {
    option.onclick = () => selectAnswer(q.id, option.dataset.optionKey, qType);
    option.onkeydown = event => {
      if (!['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      option.click();
      opts.children[index]?.focus();
    };
  });
  for (const input of opts.querySelectorAll('[data-matrix-row]')) {
    input.onchange = () => selectMatrixAnswer(q.id, input.dataset.matrixRow, input.value);
  }
  for (const group of opts.querySelectorAll('[data-scenario-choice-group]')) {
    group.onchange = () => {
      group.querySelectorAll('label.option-item').forEach(card => card.classList.toggle('selected', card.querySelector('input').checked));
      const selected = Array.from(group.querySelectorAll('input:checked'), input => input.value).join(',');
      writeScenarioAnswer(q.id, group.dataset.scenarioChoiceGroup, selected);
    };
  }
  for (const input of opts.querySelectorAll('[data-scenario-part]')) {
    input.oninput = () => writeScenarioAnswer(q.id, input.dataset.scenarioPart, input.value);
  }

  document.getElementById('prevBtn').disabled = currentQ === 0 && scenarioGroupIndex === 0;
  const nextButton = document.getElementById('nextBtn');
  const lastQuestion = currentQ === activeExam.questions.length - 1;
  nextButton.textContent = scenarioGroupIndex + 1 < groupCount ? 'Next group →' : lastQuestion ? 'Review & Submit' : 'Next →';
  const flagButton = document.getElementById('questionFlagBtn');
  const flagged = flaggedQuestions.has(q.id);
  flagButton.classList.toggle('is-flagged', flagged);
  flagButton.setAttribute('aria-pressed', String(flagged));
  flagButton.setAttribute('aria-label', flagged ? 'Remove Flag' : 'Flag');
  flagButton.querySelector('.question-flag-label').textContent = flagged ? 'Remove Flag' : 'Flag';
  renderQuestionNav();
}

function toggleCurrentQuestionFlag() {
  const questionId = activeExam?.questions?.[currentQ]?.id;
  if (!questionId) return;
  if (flaggedQuestions.has(questionId)) flaggedQuestions.delete(questionId);
  else flaggedQuestions.add(questionId);
  renderQuestion();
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
  if (normalizeStudentQuestionType(question?.type) === 'table') {
    const cells = (question?.options?.__contentTables || []).flatMap(table => table.answerCells || []);
    return cells.length > 0 && Array.isArray(ans) && ans.length >= cells.length;
  }
  return Array.isArray(ans) ? ans.length > 0 : Boolean(ans);
}

function selectAnswer(qId, key, type) {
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

function questionContentTables(question={}) {
  return Array.isArray(question.options?.__contentTables) ? question.options.__contentTables : [];
}

function questionContentTablesHTML(question={}) {
  const tables = questionContentTables(question);
  if (!tables.length) return '';
  const tableQuestion = normalizeStudentQuestionType(question.type) === 'table';
  const selectedCells = new Map((Array.isArray(answers[question.id]) ? answers[question.id] : []).map(item => {
    const [prefix, tableId, row, column, ...rest] = String(item).split(':');
    return prefix === 'tc' ? [`${tableId}:${row}:${column}`, rest.join(':')] : ['', ''];
  }));
  return `<div class="question-content-tables">
    ${tables.map((table, index) => {
      const columns = Array.isArray(table.columns) && table.columns.length ? table.columns : [];
      const rows = Array.isArray(table.rows) ? table.rows : [];
      const answersByCell = new Map((table.answerCells || []).map(cell => [`${cell.row}:${cell.column}`, cell]));
      const stylesByCell = new Map((table.cellStyles || []).map(cell => [`${cell.row}:${cell.column}`, cell]));
      return `<div class="question-content-table${tableQuestion && answersByCell.size ? ' table-with-answers' : ''}">
        ${table.caption ? `<div class="question-content-table-caption">${formatQuestionText(table.caption)}</div>` : ''}
        <div class="question-content-table-scroll">
          <table>
            <thead><tr>${columns.map(column => `<th>${formatQuestionText(column)}</th>`).join('')}</tr></thead>
            <tbody>
              ${rows.map((row, rowIndex) => `<tr class="table-row-${escapeAttr(table.rowStyles?.[rowIndex] || 'normal')}">${columns.map((_, columnIndex) => contentTableCellHTML(question, table, index, rowIndex, columnIndex, row, columns, answersByCell, stylesByCell, selectedCells, tableQuestion)).join('')}</tr>`).join('')}
            </tbody>
          </table>
        </div>
        ${tableFollowUpHTML(table.followUpText)}
      </div>`;
    }).join('')}
  </div>`;
}

function contentTableCellHTML(question, table, tableIndex, rowIndex, columnIndex, row, columns, answersByCell, stylesByCell, selectedCells, tableQuestion) {
  const cell = answersByCell.get(`${rowIndex}:${columnIndex}`);
  const style = stylesByCell.get(`${rowIndex}:${columnIndex}`) || {};
  const styleClass = [style.bold ? 'table-cell-bold' : '', style.indent ? 'table-cell-indent' : ''].filter(Boolean).join(' ');
  if (!tableQuestion || !cell) return `<td class="${styleClass}">${formatQuestionText(Array.isArray(row) ? row[columnIndex] || '' : '')}</td>`;
  const tableId = table.id || `table${tableIndex + 1}`;
  const id = `table_${question.id}_${tableIndex}_${rowIndex}_${columnIndex}`;
  const key = `${tableId}:${rowIndex}:${columnIndex}`;
  const value = selectedCells.get(key) || '';
  const prompt = Array.isArray(row) ? row[columnIndex] || '' : '';
  const label = escapeAttr([
    `Row ${rowIndex + 1}`,
    columnIndex > 0 ? row?.[0] : '',
    columns[columnIndex] || `Column ${columnIndex + 1}`,
    prompt
  ].filter(Boolean).join(', ').replace(/\*\*([\s\S]+?)\*\*/g, '$1'));
  const attributes = `id="${escapeAttr(id)}" aria-label="${label}" data-table-id="${escapeAttr(tableId)}" data-row="${rowIndex}" data-column="${columnIndex}"`;
  const control = cell.type === 'select'
    ? `<select class="table-answer-select" ${attributes}><option value=""></option>${(cell.choices || []).map(choice => `<option value="${escapeAttr(choice)}" ${value === choice ? 'selected' : ''}>${escapeHTML(choice)}</option>`).join('')}</select>`
    : `<input class="table-answer-number" ${attributes} type="number" step="any" autocomplete="off" value="${escapeAttr(value)}">`;
  return prompt
    ? `<td class="${styleClass}"><div class="table-answer-cell-content"><span class="table-answer-prompt">${formatQuestionText(prompt)}</span>${control}</div></td>`
    : `<td class="${styleClass} table-answer-cell">${control}</td>`;
}

function writeTableCellAnswer(questionId, tableId, row, column, value) {
  const key = `tc:${tableId}:${row}:${column}:`;
  const current = Array.isArray(answers[questionId]) ? answers[questionId] : [];
  answers[questionId] = current.filter(item => !String(item).startsWith(key));
  if (String(value).trim()) answers[questionId].push(`${key}${String(value).trim()}`);
  renderQuestionNav();
  queueBackendSave();
  updateProctorSession();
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
  const html = questionContentTablesHTML(question) + tableFollowUpHTML(question.options?.__tablesFollowUpText);
  wrap.innerHTML = html;
  for (const input of wrap.querySelectorAll('[data-table-id]')) {
    const save = () => writeTableCellAnswer(question.id, input.dataset.tableId, input.dataset.row, input.dataset.column, input.value);
    if (input.tagName === 'SELECT') input.onchange = save;
    else input.oninput = save;
  }
  wrap.style.display = html ? 'block' : 'none';
}

function scenarioQuestionHTML(question, selected=[], activeGroup = null) {
  const parts = Array.isArray(question.options?.parts) ? question.options.parts : [];
  const values = new Map(selected.map(item => {
    const [partId, ...rest] = String(item).split(':');
    return [partId, rest.join(':')];
  }));
  return `<div class="scenario-answer-box">
    ${parts.map((part, index) => {
      if (activeGroup !== null && index !== activeGroup) return '';
      const type = String(part.responseType || 'NUMERIC').toUpperCase();
      const value = values.get(part.id) || '';
      if (['SINGLE', 'MULTI'].includes(type)) {
        return `<fieldset class="scenario-answer-part" data-scenario-choice-group="${escapeAttr(part.id)}">
          <legend>Group ${index + 1} · ${Number(part.points || 1)} ${Number(part.points || 1) === 1 ? 'mark' : 'marks'}</legend>
          ${part.prompt ? `<p>${formatQuestionText(part.prompt)}</p>` : ''}
          ${activeGroup === null && index > 0 && question.text ? `<button class="btn btn-ghost btn-sm" type="button" onclick="document.getElementById('questionText').scrollIntoView({block: 'start'})">Back to prompt</button>` : ''}
          <p class="scenario-answer-meta">${type === 'SINGLE' ? 'Select one answer' : 'Select all correct answers'}</p>
          ${(part.choices || []).map((choice, index) => {
            const checked = value.split(',').includes(String(index));
            return `<label class="option-item${checked ? ' selected' : ''}">
              <input type="${type === 'SINGLE' ? 'radio' : 'checkbox'}" name="scenario_${escapeAttr(question.id)}_${escapeAttr(part.id)}" value="${index}" ${checked ? 'checked' : ''}>
              <span class="option-key">${String.fromCharCode(65 + index)}</span>
              <span class="option-text">${formatQuestionText(choice)}</span>
            </label>`;
          }).join('')}
        </fieldset>`;
      }
      return `<div class="scenario-answer-part">
        <div class="scenario-answer-meta">Part ${index + 1} · ${Number(part.points || 1)} mark${Number(part.points || 1)!==1?'s':''}</div>
        <label class="written-answer-label" for="scenario_${question.id}_${escapeAttr(part.id)}">${formatQuestionText(part.prompt)}</label>
        ${type === 'WRITTEN'
          ? `<textarea id="scenario_${question.id}_${escapeAttr(part.id)}" class="written-answer-input" rows="5" maxlength="8000" data-scenario-part="${escapeAttr(part.id)}">${escapeHTML(value)}</textarea>`
          : `<input id="scenario_${question.id}_${escapeAttr(part.id)}" class="numeric-answer-input" type="number" step="any" value="${escapeAttr(value)}" placeholder="Enter number" data-scenario-part="${escapeAttr(part.id)}">`}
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
  if (scenarioGroupIndex + 1 < scenarioGroupCount(activeExam.questions[currentQ])) {
    jumpToQuestion(currentQ, scenarioGroupIndex + 1);
  } else if (currentQ < activeExam.questions.length - 1) {
    jumpToQuestion(currentQ + 1);
  } else {
    confirmSubmit();
  }
}

function prevQuestion() {
  if (scenarioGroupIndex > 0) {
    jumpToQuestion(currentQ, scenarioGroupIndex - 1);
  } else if (currentQ > 0) {
    const previous = currentQ - 1;
    jumpToQuestion(previous, Math.max(0, scenarioGroupCount(activeExam.questions[previous]) - 1));
  }
}

function jumpToQuestion(i, groupIndex = 0) {
  const sameTask = currentQ === i && scenarioGroupIndex !== groupIndex;
  const previousCase = activeExam.questions[currentQ]?.options?.__caseId;
  scenarioGroupIndex = groupIndex;
  currentQ = i;
  renderQuestion();
  if (previousCase && previousCase === activeExam.questions[i]?.options?.__caseId) {
    if (window.matchMedia?.('(min-width: 900px)').matches) {
      const taskPane = document.querySelector('.exam-case-task-pane');
      if (taskPane) taskPane.scrollTop = 0;
    } else {
      const background = document.querySelector('#examCaseBackground details');
      if (background) background.open = false;
    }
  }
  if (sameTask && (!previousCase || !window.matchMedia?.('(min-width: 900px)').matches)) {
    document.getElementById('questionText')?.scrollIntoView({ block: 'start' });
  }
  updateProctorSession();
}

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
  let section = examSectionAt(activeExam.questions, 0);
  body.innerHTML = examQuestionGroups(activeExam.questions).map(({ start: index, end }, number) => {
    const q = activeExam.questions[index];
    const boundary = q.options?.__sectionStart;
    const nextSection = boundary === 'A' || boundary === 'B' ? boundary : section;
    const heading = nextSection && (index === 0 || nextSection !== section)
      ? `<h3 class="question-nav-section">Section ${nextSection}</h3>`
      : '';
    section = nextSection;
    const tasks = activeExam.questions.slice(index, end + 1);
    const current = index <= currentQ && currentQ <= end;
    const answered = tasks.every(task => answerComplete(task.id));
    const flagged = tasks.some(task => flaggedQuestions.has(task.id));
    const status = current ? 'current' : answered ? 'answered' : 'unanswered';
    const label = `Question ${number + 1}, ${current ? 'current' : answered ? 'answered' : 'unanswered'}${flagged ? ', flagged for review' : ''}`;
    return `${heading}<button class="q-nav-btn ${status}${flagged ? ' flagged' : ''}" type="button" aria-label="${label}" ${current ? 'aria-current="step"' : ''} title="${label}" onclick="jumpFromNavigator(${index})">
      ${number + 1}${flagged ? '<span class="q-nav-flag" aria-hidden="true">⚑</span>' : ''}
    </button>`;
  }).join('');
}
