function questionDraftNumberOffset() {
  const examId = document.getElementById('qExamAssign')?.value;
  const exam = getExams().find(item => item.id === examId);
  const editId = document.getElementById('editQuestionId')?.value;
  const questions = exam?.questions || [];
  const section = document.getElementById('qAuthorSection')?.value;
  const startsB = questions.findIndex(question => question.options?.__sectionStart === 'B');
  if (!editId && section === 'A' && startsB >= 0) return examQuestionGroups(questions.slice(0, startsB)).length;
  if (questions.some(question => question.options?.__caseId)) {
    const groups = examQuestionGroups(questions);
    if (!editId) return groups.length;
    const index = questions.findIndex(question => question.id === editId);
    return Math.max(0, groups.findIndex(group => index >= group.start && index <= group.end));
  }
  if (editId) return Math.max(0, questions.findIndex(question => question.id === editId));
  return Number(exam?.questionCount ?? exam?.questions?.length ?? 0);
}

let activeQuestionDraftId;
let editedCaseTasks = new Map();

function showQuestionDraft(draftId, focus = false) {
  const index = questionDraftIds.indexOf(draftId);
  if (index < 0) return;
  activeQuestionDraftId = draftId;
  for (const id of questionDraftIds) {
    const card = document.getElementById(`questionCard_${id}`);
    if (card) card.hidden = id !== draftId;
  }
  const jump = document.getElementById('questionDraftJump');
  if (jump) {
    const offset = questionDraftNumberOffset();
    for (const [position, option] of Array.from(jump.options || []).entries()) {
      const text = document.getElementById(`qText_${option.value}`)?.value.trim().replace(/\s+/g, ' ');
      const snippet = text && (text.length > 36 ? `${text.slice(0, 36)}…` : text);
      const isCaseTask = Boolean(document.getElementById(`qCaseId_${option.value}`)?.value);
      const label = isCaseTask ? `Task ${position + 1}` : `Question ${offset + position + 1}`;
      const type = document.getElementById(`qType_${option.value}`);
      const marks = document.getElementById(`qCalculatedMarks_${option.value}`);
      const value = marks && !marks.hidden ? marks.value : document.getElementById(`qPoints_${option.value}`)?.value;
      option.textContent = isCaseTask
        ? `${label} · ${type.selectedOptions[0].textContent} · ${value || '0'} mark${Number(value) === 1 ? '' : 's'}`
        : `${label} · ${snippet || 'Draft'}`;
    }
    jump.value = draftId;
    document.getElementById('questionDraftPrevious').disabled = index === 0;
    document.getElementById('questionDraftNext').disabled = index === questionDraftIds.length - 1;
  }
  const preview = document.getElementById('previewQuestionDraft');
  const previewCase = document.getElementById('previewCaseDraft');
  const isCase = Boolean(document.getElementById(`qCaseId_${draftId}`)?.value);
  if (preview) preview.textContent = isCase ? 'Preview task' : 'Preview';
  if (previewCase) previewCase.hidden = !isCase;
  const editing = Boolean(document.getElementById('editQuestionId')?.value);
  const taskActions = document.getElementById('questionTaskActions');
  if (taskActions) {
    taskActions.hidden = editing && !isCase;
    document.getElementById('questionTaskActionsHint').hidden = isCase;
    document.getElementById('convertQuestionBtn').onclick = isCase ? () => addQuestionDraft() : startQuestionCase;
  }
  const add = document.getElementById('addQuestionDraftBtn');
  if (add) add.hidden = isCase || editing;
  const caseActions = document.getElementById('caseDraftActions');
  if (caseActions) {
    caseActions.hidden = !isCase;
    document.getElementById('caseTaskEarlier').disabled = index === 0;
    document.getElementById('caseTaskLater').disabled = index === questionDraftIds.length - 1;
  }
  if (focus) {
    const body = document.querySelector('#questionModal .modal-body');
    if (body) body.scrollTop = 0;
    document.getElementById(`qText_${draftId}`)?.focus({ preventScroll: true });
  }
}

function stepQuestionDraft(direction) {
  const index = questionDraftIds.indexOf(activeQuestionDraftId);
  showQuestionDraft(questionDraftIds[index + direction], true);
}

function renderQuestionDrafts(questions=[]) {
  const list = document.getElementById('questionDraftList');
  if (!list) return;
  const pasteDrafts = questionDraftIds.map(draftId => {
    const field = document.getElementById(`optionPaste_${draftId}`);
    return field && { value: field.value, open: field.closest('details').open };
  });
  const inactivePanels = questionDraftIds.flatMap(draftId => {
    if (!document.getElementById(`qCaseId_${draftId}`)?.value) return [];
    return ['answerOptionsUI', 'trueFalseKeyUI', 'numericKeyUI', 'matrixKeyUI', 'scenarioKeyUI']
      .map(prefix => document.getElementById(`${prefix}_${draftId}`))
      .filter(panel => panel?.style.display === 'none');
  });
  const offset = questionDraftNumberOffset();
  list.innerHTML = questionDraftIds.map((draftId, index) => questionDraftTemplate(draftId, offset + index + 1, questions[index] || {})).join('');
  for (const panel of inactivePanels) document.getElementById(panel.id)?.replaceWith(panel);
  const background = list.querySelector?.('.question-case-background');
  if (background) list.prepend(background);
  questionDraftIds.forEach((draftId, index) => {
    const savedPaste = pasteDrafts[index];
    if (savedPaste) {
      const field = document.getElementById(`optionPaste_${draftId}`);
      field.value = savedPaste.value;
      field.closest('details').open = savedPaste.open;
    }
    updateCorrectKeyUI(draftId);
    bindQuestionDraftEnterFlow(draftId);
  });
  list.oninput = event => {
    if (event.target.id.startsWith('qPoints_') || event.target.id.startsWith('scenarioPoints_') || event.target.matches('[data-editor-answer-weight], .matrix-row-marks')) updateQuestionMarksSummary();
  };
  const saveBtn = document.getElementById('saveQuestionBtn');
  const editId = document.getElementById('editQuestionId')?.value;
  const jump = document.getElementById('questionDraftJump');
  if (jump) {
    const isCase = Boolean(questions[0]?.options?.__caseId);
    jump.innerHTML = questionDraftIds.map((id, index) =>
      `<option value="${id}">${isCase ? `Task ${index + 1}` : `Question ${offset + index + 1} · ${index + 1} of ${questionDraftIds.length} drafts`}</option>`
    ).join('');
    document.getElementById('questionDraftNavigation').hidden = Boolean(editId) && !isCase;
  }
  showQuestionDraft(questionDraftIds.includes(activeQuestionDraftId) ? activeQuestionDraftId : questionDraftIds[0]);
  if (saveBtn) saveBtn.textContent = questions[0]?.options?.__caseId ? 'Save case' : editId || questionDraftIds.length === 1 ? 'Save Question' : 'Save Questions';
  updateQuestionMarksSummary();
}

function useTableAnswers(draftId) {
  return document.getElementById(`qType_${draftId}`)?.value === 'table';
}

function tableAnswerPoints(tables) {
  return Number(tables.flatMap(table => table.answerCells).reduce((sum, cell) => sum + Number(cell.weight || 0), 0).toFixed(2));
}

function formatMarks(value) {
  return String(Number(Number(value).toFixed(2)));
}

function matrixDraftMarks(draftId) {
  return Number(formatMarks(Array.from(document.querySelectorAll(`#matrixRows_${draftId} .matrix-row-marks`))
    .reduce((sum, input) => sum + Number(input.value || 0), 0)));
}

function updateQuestionMarksSummary() {
  const examId = document.getElementById('qExamAssign')?.value;
  const exam = getExams().find(item => item.id === examId);
  const total = Number(exam?.totalMarks || 100);
  const editId = document.getElementById('editQuestionId')?.value;
  const assignedPoints = question => {
    if (String(question.type).toLowerCase() !== 'table') return Number(question.points || 1);
    const cells = (question.options?.__contentTables || []).flatMap(table => table.answerCells || []);
    return cells.length ? tableAnswerPoints([{ answerCells: cells }]) : Number(question.points || 1);
  };
  const existing = (exam?.questions || []).reduce((sum, question) => sum + assignedPoints(question), 0);
  const editedIds = new Set([...editedCaseTasks.values()].map(task => task.id));
  if (editId) editedIds.add(editId);
  const editedPoints = (exam?.questions || []).reduce((sum, question) => sum + (editedIds.has(question.id) ? assignedPoints(question) : 0), 0);
  const drafts = questionDraftIds.reduce((sum, draftId) => {
    const type = useTableAnswers(draftId) ? 'table' : document.getElementById(`qType_${draftId}`)?.value;
    const points = type === 'matrix' ? matrixDraftMarks(draftId) : type === 'scenario'
      ? Array.from(document.querySelectorAll(`#scenarioParts_${draftId} .scenario-part-item`)).reduce((partSum, part) => partSum + Number(document.getElementById(`scenarioPoints_${draftId}_${part.dataset.partId}`)?.value || 0), 0)
      : type === 'table'
        ? tableAnswerPoints(collectContentTablesFromDraft(draftId, { allowEmpty:true }))
        : Number(document.getElementById(`qPoints_${draftId}`)?.value || 0);
    const calculatedMarks = document.getElementById(`qCalculatedMarks_${draftId}`);
    if (calculatedMarks) calculatedMarks.value = formatMarks(points);
    return sum + points;
  }, 0);
  const caseMarks = document.getElementById('caseDraftMarks');
  if (caseMarks && questionDraftIds[0] && document.getElementById(`qCaseId_${questionDraftIds[0]}`)?.value) {
    caseMarks.textContent = `Case total · ${formatMarks(drafts)} marks`;
  }
  const assigned = existing - editedPoints + drafts;
  const remaining = total - assigned;
  const summary = document.getElementById('questionMarksSummary');
  const progress = summary?.querySelector('.question-marks-progress');
  if (!summary) return;
  document.getElementById('questionMarksAssigned').textContent = `${formatMarks(assigned)} / ${formatMarks(total)}`;
  document.getElementById('questionMarksRemaining').textContent = formatMarks(remaining);
  document.getElementById('questionMarksProgress').style.width = `${Math.min(100, Math.max(0, assigned / total * 100))}%`;
  progress.setAttribute('aria-valuemax', String(total));
  progress.setAttribute('aria-valuenow', String(Math.max(0, Math.min(total, assigned))));
  summary.classList.toggle('is-over-budget', remaining < 0);
  if (caseMarks && !document.getElementById('caseDraftActions')?.hidden) showQuestionDraft(activeQuestionDraftId);
}

function startQuestionCase() {
  const tasks = collectQuestionDraftValues({ allowPartial: true });
  if (!tasks.length || tasks[0].options.__caseId) return;
  if (tasks.length > 30) {
    showToast('A case supports up to 30 tasks.', 'error');
    return;
  }
  const first = tasks[0];
  const tables = first.options.__contentTables || [];
  const referenceTables = tables.filter(table => !table.answerCells?.length);
  const convert = mode => {
    const caseId = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
    for (const task of tasks) task.options.__caseId = caseId;
    first.options.__caseTitle = '';
    first.options.__caseBackground = '';
    if (mode === 'background') {
      first.options.__caseBackground = first.text;
      first.options.__caseImage = first.imageData;
      first.options.__caseImageFollowUp = first.options.__imageFollowUpText;
      first.options.__contentTables = tables.map(table => ({ ...table, reference: referenceTables.includes(table) }));
      first.text = '';
      first.imageData = '';
      delete first.options.__imageFollowUpText;
    }
    document.getElementById('qModalTitle').textContent = 'Create case';
    activeQuestionDraftId = questionDraftIds[0];
    renderQuestionDrafts(tasks);
    document.getElementById(`qType_${activeQuestionDraftId}`)?.focus();
  };
  if (!first.text && !first.imageData && !referenceTables.length) {
    convert('task');
    return;
  }
  const dialog = document.getElementById('convertQuestionDialog');
  dialog.returnValue = '';
  dialog.addEventListener('close', () => {
    if (['task', 'background'].includes(dialog.returnValue)) convert(dialog.returnValue);
  }, { once: true });
  dialog.showModal();
}

function addQuestionDraft(question={}) {
  const values = collectQuestionDraftValues({ allowPartial:true });
  if (values[0]?.options.__caseId && values.length >= 30) {
    showToast('A case supports up to 30 tasks.', 'error');
    return;
  }
  const draftId = `draft${++questionDraftCounter}`;
  questionDraftIds.push(draftId);
  activeQuestionDraftId = draftId;
  const caseId = values[0]?.options.__caseId;
  renderQuestionDrafts([...values, caseId ? { ...question, options: { ...question.options, __caseId: caseId } } : question]);
  showQuestionDraft(draftId, true);
  if (caseId) document.getElementById(`qType_${draftId}`)?.focus();
}

function moveCaseTask(direction) {
  const index = questionDraftIds.indexOf(activeQuestionDraftId);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= questionDraftIds.length) return;
  const tasks = collectQuestionDraftValues({ allowPartial: true });
  const first = tasks[0].options;
  const { __caseTitle, __caseBackground, __caseImage, __caseImageFollowUp, __sectionStart } = first;
  if (!first.__caseId) return;
  const references = (first.__contentTables || []).filter(table => table.reference ?? !table.answerCells?.length);
  if (target === 0 || index === 0) {
    first.__contentTables = (first.__contentTables || []).filter(table => !(table.reference ?? !table.answerCells?.length));
    delete first.__caseTitle;
    delete first.__caseBackground;
    delete first.__caseImage;
    delete first.__caseImageFollowUp;
    delete first.__sectionStart;
  }
  [tasks[index], tasks[target]] = [tasks[target], tasks[index]];
  [questionDraftIds[index], questionDraftIds[target]] = [questionDraftIds[target], questionDraftIds[index]];
  if (target === 0 || index === 0) {
    const newFirst = tasks[0].options;
    // Reference tables belong to the case, so they follow its background.
    const tables = newFirst.__contentTables || [];
    const tableIds = new Set(tables.map(table => table.id));
    const uniqueReferences = references.map(table => {
      let id = table.id;
      while (tableIds.has(id)) id += '_ref';
      tableIds.add(id);
      return { ...table, id };
    });
    Object.assign(newFirst, {
      __caseTitle, __caseBackground, __caseImage, __caseImageFollowUp,
      ...(__sectionStart ? { __sectionStart } : {}),
      __contentTables: [...uniqueReferences, ...tables]
    });
  }
  renderQuestionDrafts(tasks);
}

function duplicateCaseTask() {
  const index = questionDraftIds.indexOf(activeQuestionDraftId);
  if (index < 0) return;
  const task = getDraftQuestionData(activeQuestionDraftId, index, { allowPartial: true });
  if (!task.options.__caseId) return;
  const { __caseTitle, __caseBackground, __caseImage, __caseImageFollowUp, __sectionStart, ...options } = task.options;
  if (__caseTitle !== undefined && options.__contentTables) {
    options.__contentTables = options.__contentTables.filter(table => !(table.reference ?? !table.answerCells?.length));
  }
  addQuestionDraft({ ...task, options });
}

function removeQuestionDraft(draftId) {
  if (questionDraftIds.length <= 1 || editedCaseTasks.has(draftId)) return;
  const values = collectQuestionDraftValues({ allowPartial:true });
  const removeIndex = questionDraftIds.indexOf(draftId);
  questionDraftIds = questionDraftIds.filter(id => id !== draftId);
  values.splice(removeIndex, 1);
  activeQuestionDraftId = questionDraftIds[Math.min(removeIndex, questionDraftIds.length - 1)];
  renderQuestionDrafts(values);
  showQuestionDraft(activeQuestionDraftId, true);
}

function updateCorrectKeyUI(draftId) {
  const typeEl = document.getElementById(`qType_${draftId}`);
  const optionsEl = document.getElementById(`answerOptionsUI_${draftId}`);
  const writtenEl = document.getElementById(`writtenAnswerUI_${draftId}`);
  const trueFalseEl = document.getElementById(`trueFalseKeyUI_${draftId}`);
  const numericEl = document.getElementById(`numericKeyUI_${draftId}`);
  const matrixEl = document.getElementById(`matrixKeyUI_${draftId}`);
  const scenarioEl = document.getElementById(`scenarioKeyUI_${draftId}`);
  const marksField = document.getElementById(`qPoints_${draftId}`);
  const calculatedMarks = document.getElementById(`qCalculatedMarks_${draftId}`);
  const tableMarksNote = document.getElementById(`tableMarksNote_${draftId}`);
  if (!typeEl || !optionsEl || !writtenEl || !trueFalseEl || !numericEl || !matrixEl || !scenarioEl) return;
  const type = typeEl.value;
  const tableModeOn = type === 'table';
  if (!tableModeOn) Array.from(typeEl.options || []).find(option => option.value === 'table')?.remove();
  optionsEl.dataset.responseType = type;
  trueFalseEl.style.display = type === 'true_false' ? 'block' : 'none';
  numericEl.style.display = type === 'numeric' ? 'block' : 'none';
  matrixEl.style.display = type === 'matrix' ? 'block' : 'none';
  scenarioEl.style.display = type === 'scenario' ? 'block' : 'none';
  writtenEl.style.display = type === 'written' ? 'flex' : 'none';
  optionsEl.style.display = (type === 'single' || type === 'multi') ? 'grid' : 'none';
  const usesCalculatedMarks = tableModeOn || type === 'scenario' || type === 'matrix';
  if (marksField) {
    marksField.hidden = usesCalculatedMarks;
    marksField.disabled = usesCalculatedMarks;
  }
  if (calculatedMarks) calculatedMarks.hidden = !usesCalculatedMarks;
  tableMarksNote?.classList.toggle('is-hidden', !tableModeOn);
  document.querySelectorAll(`#scenarioParts_${draftId} .scenario-part-item`).forEach(item => {
    toggleScenarioPartAnswer(draftId, item.dataset.partId);
  });
  updateQuestionMarksSummary();
}

function addMatrixRow(draftId) {
  const rowsEl = document.getElementById(`matrixRows_${draftId}`);
  if (!rowsEl) return;
  const rowId = `r${rowsEl.children.length + 1}_${Math.floor(Math.random() * 10000)}`;
  const columns = Array.from(document.querySelectorAll(`#matrixColumns_${draftId} .matrix-column-input`)).map(input => ({ id: input.dataset.columnId, label: input.value.trim() }));
  rowsEl.insertAdjacentHTML('beforeend', matrixRowTemplate(draftId, { id: rowId, text: '' }, rowsEl.children.length, columns, ''));
  document.getElementById(`matrixRowText_${draftId}_${rowId}`)?.focus();
  updateQuestionMarksSummary();
}

function removeMatrixRow(draftId, rowId) {
  const rowsEl = document.getElementById(`matrixRows_${draftId}`);
  const rowEl = Array.from(rowsEl?.children || []).find(child => child.dataset.rowId === rowId);
  if (!rowEl || rowsEl.children.length <= 1) return;
  const focusRow = rowEl.nextElementSibling || rowEl.previousElementSibling;
  rowEl.remove();
  Array.from(rowsEl.children).forEach((row, index) => {
    row.querySelector('.matrix-statement-input').setAttribute('aria-label', `Statement ${index + 1}`);
    row.querySelector('.matrix-row-marks').setAttribute('aria-label', `Marks for statement ${index + 1}`);
    row.querySelector('.matrix-remove-statement').setAttribute('aria-label', `Remove statement ${index + 1}`);
  });
  focusRow?.querySelector('.matrix-statement-input')?.focus();
  updateQuestionMarksSummary();
}

function addMatrixColumn(draftId) {
  const questions = collectQuestionDraftValues({ allowPartial:true });
  const index = questionDraftIds.indexOf(draftId);
  if (index < 0) return;
  const columns = questions[index].options.columns || [];
  let number = 1;
  while (columns.some(column => column.id === `c${number}`)) number++;
  columns.push({ id: `c${number}`, label: `Column ${columns.length + 1}` });
  questions[index].options.columns = columns;
  renderQuestionDrafts(questions);
  requestAnimationFrame(() => document.getElementById(`matrixCol_${draftId}_c${number}`)?.focus());
}

function removeMatrixColumn(draftId, columnId) {
  const questions = collectQuestionDraftValues({ allowPartial:true });
  const index = questionDraftIds.indexOf(draftId);
  if (index < 0) return;
  const columns = questions[index].options.columns || [];
  if (columns.length <= 2 || !columns.some(column => column.id === columnId)) return;
  questions[index].options.columns = columns.filter(column => column.id !== columnId);
  questions[index].correctKeys = questions[index].correctKeys.filter(key => !key.endsWith(`:${columnId}`));
  renderQuestionDrafts(questions);
}

function addQuestionOption(draftId) {
  const questions = collectQuestionDraftValues({ allowPartial:true });
  const index = questionDraftIds.indexOf(draftId);
  if (index < 0) return;
  const used = Object.keys(questions[index].options).filter(key => !key.startsWith('__'));
  let keyIndex = 0;
  while (used.includes(contentTableColumnLabel(keyIndex))) keyIndex++;
  const key = contentTableColumnLabel(keyIndex);
  questions[index].options[key] = '';
  renderQuestionDrafts(questions);
  requestAnimationFrame(() => document.getElementById(`opt_${draftId}_${key}`)?.focus());
}

function removeQuestionOption(draftId, key) {
  const questions = collectQuestionDraftValues({ allowPartial:true });
  const index = questionDraftIds.indexOf(draftId);
  if (index < 0) return;
  const options = questions[index].options;
  const keys = Object.keys(options).filter(optionKey => !optionKey.startsWith('__'));
  if (keys.length <= 2 || !Object.hasOwn(options, key)) return;
  delete options[key];
  const remaining = keys.filter(optionKey => optionKey !== key);
  if (questions[index].type === 'single' && questions[index].correctKeys[0] === key) questions[index].correctKeys = [remaining[0]];
  else questions[index].correctKeys = questions[index].correctKeys.filter(correctKey => correctKey !== key);
  renderQuestionDrafts(questions);
}

function addScenarioPart(draftId) {
  const partsEl = document.getElementById(`scenarioParts_${draftId}`);
  if (!partsEl) return;
  const partId = `p${partsEl.children.length + 1}_${Math.floor(Math.random() * 10000)}`;
  partsEl.insertAdjacentHTML('beforeend', scenarioPartTemplate(draftId, { id: partId, prompt: '', responseType: 'SINGLE', points: 1, tolerance: 0 }, partsEl.children.length));
  toggleScenarioPartAnswer(draftId, partId);
  updateQuestionMarksSummary();
}

function removeScenarioPart(draftId, partId) {
  const partsEl = document.getElementById(`scenarioParts_${draftId}`);
  const partEl = Array.from(partsEl?.children || []).find(child => child.dataset.partId === partId);
  if (partEl && partsEl.children.length > 1) {
    partEl.remove();
    Array.from(partsEl.querySelectorAll('[data-scenario-group-title]')).forEach((title, index) => { title.textContent = `Group ${index + 1}`; });
  }
  updateQuestionMarksSummary();
}

function toggleScenarioPartAnswer(draftId, partId) {
  const type = document.getElementById(`scenarioType_${draftId}_${partId}`)?.value || 'NUMERIC';
  const answerWrap = document.getElementById(`scenarioAnswerWrap_${draftId}_${partId}`);
  const toleranceWrap = document.getElementById(`scenarioToleranceWrap_${draftId}_${partId}`);
  const showNumeric = type === 'NUMERIC';
  if (answerWrap) answerWrap.style.display = showNumeric ? 'block' : 'none';
  if (toleranceWrap) toleranceWrap.style.display = showNumeric ? 'block' : 'none';
  const panel = answerWrap?.closest('.scenario-part-item')?.querySelector('[data-scenario-choices]');
  if (!panel) return;
  panel.hidden = !['SINGLE', 'MULTI'].includes(type);
  for (const key of panel.querySelectorAll('[data-scenario-correct]')) {
    key.type = type === 'SINGLE' ? 'radio' : 'checkbox';
    key.name = `scenarioKey_${draftId}_${partId}`;
  }
}

function addScenarioChoice(button) {
  const list = button.closest('[data-scenario-choices]').querySelector('[data-scenario-choice-list]');
  if (list.children.length >= 26) return;
  list.insertAdjacentHTML('beforeend', scenarioChoiceRow('', list.children.length));
  const previousKey = list.querySelector('[data-scenario-correct]');
  const newKey = list.lastElementChild.querySelector('[data-scenario-correct]');
  newKey.type = previousKey.type;
  newKey.name = previousKey.name;
  list.lastElementChild.querySelector('[data-scenario-choice]').focus();
}

function fillScenarioChoices(button) {
  const panel = button.closest('[data-scenario-choices]');
  const editor = button.closest('details').querySelector('textarea');
  const choices = editor.value.split(/\r\n|[\r\n]/).map(line => line.trim().replace(/^(?:\([a-z0-9]+\)|[a-z0-9]+[.)])\s+/i, '')).filter(Boolean);
  if (choices.length < 2 || choices.length > 26) {
    showToast('Enter 2 to 26 choices, one per line.', 'error');
    return;
  }
  panel.querySelector('[data-scenario-choice-list]').innerHTML = choices.map((choice, index) => scenarioChoiceRow(choice, index)).join('');
  const part = panel.closest('[data-part-id]');
  const draft = panel.closest('.question-draft-card');
  toggleScenarioPartAnswer(draft.dataset.draftId, part.dataset.partId);
  editor.value = '';
}

function collectContentTablesFromDraft(draftId, opts={}) {
  return Array.from(document.querySelectorAll(`#contentTables_${draftId} .content-table-card`)).map((card, tableIndex) => {
    const columns = Array.from(card.querySelectorAll('.content-table-column')).map(input => input.value.trim());
    const rowElements = Array.from(card.querySelectorAll('.content-table-editor tbody tr'));
    const rows = rowElements.map(row => {
      const cells = Array.from(row.querySelectorAll('.content-table-cell')).map(input => input.value.trim());
      while (cells.length < columns.length) cells.push('');
      return cells.slice(0, columns.length);
    });
    const editorCells = Array.from(card.querySelectorAll('.content-table-editor-cell'));
    const answerCells = editorCells.filter(cell => cell.dataset.answerType).map(cell => ({
      row: Number(cell.dataset.rowIndex),
      column: Number(cell.dataset.columnIndex),
      type: cell.dataset.answerType,
      answer: cell.dataset.answer || '',
      weight: Number(cell.dataset.weight || 1),
      ...(cell.dataset.answerType === 'select' ? { choices: JSON.parse(cell.dataset.choices || '[]') } : { tolerance: Number(cell.dataset.tolerance || 0) })
    }));
    const rowStyles = rowElements.map(row => row.dataset.rowStyle || 'normal');
    const cellStyles = editorCells.flatMap(cell => cell.dataset.bold === 'true' || cell.dataset.indent === 'true' ? [{
      row: Number(cell.dataset.rowIndex),
      column: Number(cell.dataset.columnIndex),
      bold: cell.dataset.bold === 'true',
      indent: cell.dataset.indent === 'true'
    }] : []);
    return {
      ...(card.dataset.referenceTable !== undefined ? { reference: true } : { reference: false }),
      id: card.dataset.tableId || `table${tableIndex + 1}_${Math.floor(Math.random() * 10000)}`,
      caption: card.querySelector('.content-table-caption')?.value.trim() || '',
      followUpText: document.getElementById?.(`tableFollowUp_${draftId}_${tableIndex}`)?.value.trim() || '',
      columns,
      rows,
      answerCells,
      rowStyles,
      cellStyles
    };
  }).filter(table => {
    if (opts.allowEmpty) return true;
    const hasCaption = Boolean(table.caption);
    const hasCell = table.rows.some(row => row.some(Boolean));
    return hasCaption || table.columns.some(Boolean) || hasCell || table.answerCells.length > 0;
  });
}

function renderContentTablesForDraft(draftId, tables) {
  const list = document.getElementById(`contentTables_${draftId}`);
  if (!list) return;
  const dialog = document.getElementById(`tableEditor_${draftId}`);
  const activeIndex = dialog.open ? Number(dialog.dataset.tableIndex) : -1;
  list.innerHTML = tables.map((table, index) => contentTableEditorTemplate(draftId, table, index)).join('');
  for (const card of list.children) card.hidden = Number(card.dataset.tableIndex) !== activeIndex;
  if (!dialog.open) {
    document.getElementById(`tableSummaries_${draftId}`).innerHTML = contentTableSummaries(draftId, tables);
    const references = document.getElementById(`referenceTables_${draftId}`);
    if (references) references.innerHTML = contentTableSummaries(draftId, tables, true);
  }
  updateCorrectKeyUI(draftId);
}

function openContentTableEditor(draftId, tableIndex, create = false, reference = false, viewKey = false) {
  const dialog = document.getElementById(`tableEditor_${draftId}`);
  if (!dialog || dialog.open) return;
  const original = collectContentTablesFromDraft(draftId, { allowEmpty: true });
  if (!create && !original[tableIndex]) return;
  const typeField = document.getElementById(`qType_${draftId}`);
  const originalType = typeField.value;
  const opener = document.activeElement;
  const fallback = opener?.dataset.editTable !== undefined ? `[data-edit-table="${tableIndex}"]` : '[data-add-table]';
  const tables = create ? [...original, {
    id: `table${original.length + 1}_${Math.floor(Math.random() * 10000)}`,
    reference,
    columns: ['Particulars', 'Amount'],
    rows: [['', '']]
  }] : original;
  dialog.dataset.tableIndex = String(tableIndex);
  dialog.returnValue = '';
  document.getElementById(`tableEditorTitle_${draftId}`).textContent = `${create ? 'Add' : 'Edit'} table ${tableIndex + 1}`;
  dialog.addEventListener('close', () => {
    const applied = dialog.returnValue === 'apply';
    const result = applied ? collectContentTablesFromDraft(draftId, { allowEmpty: true }) : original;
    if (!applied) typeField.value = originalType;
    renderContentTablesForDraft(draftId, result);
    if (opener?.isConnected) opener.focus();
    else document.getElementById(`questionCard_${draftId}`)?.querySelector(fallback)?.focus();
  }, { once: true });
  dialog.showModal();
  renderContentTablesForDraft(draftId, tables);
  const card = contentTableCard(draftId, tableIndex);
  const keyButton = viewKey && useTableAnswers(draftId) && card?.querySelector('[data-table-key-toggle]');
  if (keyButton) {
    toggleTableAnswerKey(keyButton);
    keyButton.focus();
  } else {
    card?.querySelector('.content-table-caption')?.focus();
  }
}

function addContentTable(draftId, reference = false) {
  const count = document.getElementById(`contentTables_${draftId}`)?.children.length || 0;
  openContentTableEditor(draftId, count, true, reference);
}

function removeContentTable(draftId, tableIndex) {
  const tables = collectContentTablesFromDraft(draftId, { allowEmpty:true });
  tables.splice(tableIndex, 1);
  renderContentTablesForDraft(draftId, tables);
}

function addContentTableColumn(draftId, tableIndex) {
  const tables = collectContentTablesFromDraft(draftId, { allowEmpty:true });
  const table = tables[tableIndex];
  if (!table) return;
  const columnIndex = table.columns.length;
  table.columns.push('');
  table.rows = table.rows.map(row => [...row, '']);
  table.answerCells = (table.answerCells || []).filter(cell => cell.column < table.columns.length - 1);
  renderContentTablesForDraft(draftId, tables);
  requestAnimationFrame(() => document.querySelector(`#contentTables_${draftId} .content-table-card[data-table-index="${tableIndex}"] tbody tr:first-child .content-table-cell[data-column-index="${columnIndex}"]`)?.focus());
}

function removeContentTableColumn(draftId, tableIndex, columnIndex) {
  const tables = collectContentTablesFromDraft(draftId, { allowEmpty:true });
  const table = tables[tableIndex];
  if (!table || table.columns.length <= 1) return;
  table.columns.splice(columnIndex, 1);
  table.rows = table.rows.map(row => row.filter((_, index) => index !== columnIndex));
  table.answerCells = (table.answerCells || []).filter(cell => cell.column !== columnIndex).map(cell => ({ ...cell, column: cell.column > columnIndex ? cell.column - 1 : cell.column }));
  table.cellStyles = (table.cellStyles || []).filter(cell => cell.column !== columnIndex).map(cell => ({ ...cell, column: cell.column > columnIndex ? cell.column - 1 : cell.column }));
  renderContentTablesForDraft(draftId, tables);
}

function addContentTableRow(draftId, tableIndex, focusColumn=0) {
  const tables = collectContentTablesFromDraft(draftId, { allowEmpty:true });
  const table = tables[tableIndex];
  if (!table) return;
  table.rows.push(table.columns.map(() => ''));
  renderContentTablesForDraft(draftId, tables);
  const rowIndex = table.rows.length - 1;
  requestAnimationFrame(() => document.querySelector(`#contentTables_${draftId} .content-table-card[data-table-index="${tableIndex}"] tbody tr[data-row-index="${rowIndex}"] .content-table-cell[data-column-index="${focusColumn}"]`)?.focus());
}

function removeContentTableRow(draftId, tableIndex, rowIndex) {
  const tables = collectContentTablesFromDraft(draftId, { allowEmpty:true });
  const table = tables[tableIndex];
  if (!table || table.rows.length <= 1) return;
  table.rows.splice(rowIndex, 1);
  table.answerCells = (table.answerCells || []).filter(cell => cell.row !== rowIndex).map(cell => ({ ...cell, row: cell.row > rowIndex ? cell.row - 1 : cell.row }));
  table.cellStyles = (table.cellStyles || []).filter(cell => cell.row !== rowIndex).map(cell => ({ ...cell, row: cell.row > rowIndex ? cell.row - 1 : cell.row }));
  renderContentTablesForDraft(draftId, tables);
}

function getDraftQuestionData(draftId, index, opts={}) {
  const text = document.getElementById(`qText_${draftId}`)?.value.trim() || '';
  const remark = document.getElementById(`qRemark_${draftId}`)?.value.trim() || '';
  const imageData = document.getElementById(`imageData_${draftId}`)?.value || '';
  const remarkImageData = document.getElementById(`remarkImageData_${draftId}`)?.value || '';
  const videoInput = document.getElementById(`remarkVideoData_${draftId}`);
  const videoLink = videoInput?.value.trim() || '';
  const preview = videoLink ? validateQuestionVideoField(videoInput) : '';
  if (videoLink && !preview && !opts.allowPartial) {
    const error = new Error('Enter a valid HTTPS Google Drive video file link.');
    error.field = videoInput;
    throw error;
  }
  const remarkVideoUrl = preview || videoLink || (videoInput?.dataset.legacy === 'true' ? preservedReviewVideo : '');
  const type = useTableAnswers(draftId) ? 'table' : normalizeQuestionType(document.getElementById(`qType_${draftId}`)?.value || 'single');
  const contentTables = collectContentTablesFromDraft(draftId);
  const imageFollowUpText = document.getElementById(`imageFollowUp_${draftId}`)?.value.trim() || '';
  const tablesFollowUpText = document.getElementById(`tablesFollowUp_${draftId}`)?.value.trim() || '';
  const sectionStart = document.getElementById(`qSection_${draftId}`)?.value;
  const caseId = document.getElementById(`qCaseId_${draftId}`)?.value;
  const caseTitle = document.getElementById(`qCaseTitle_${draftId}`);
  const caseBackground = document.getElementById(`qCaseBackground_${draftId}`);
  if (caseTitle && !opts.allowPartial && !caseTitle.value.trim()) throw new Error('Enter a title for the Section B case.');
  const withQuestionContent = options => ({
    ...attachContentTables(options, caseId && type !== 'table' && !opts.allowPartial
      ? contentTables.map(table => ({ ...table, answerCells: [] }))
      : contentTables, imageFollowUpText),
    ...(tablesFollowUpText ? { __tablesFollowUpText: tablesFollowUpText } : {}),
    ...(sectionStart ? { __sectionStart: sectionStart } : {}),
    ...(caseId ? { __caseId: caseId } : {}),
    ...(caseTitle ? {
      __caseTitle: caseTitle.value.trim(),
      __caseBackground: caseBackground.value.trim(),
      __caseImage: document.getElementById(`caseImage_${draftId}`)?.value || '',
      __caseImageFollowUp: document.getElementById(`caseImageFollowUp_${draftId}`)?.value.trim() || ''
    } : {})
  });
  const points = type === 'matrix' ? matrixDraftMarks(draftId) : type === 'table'
    ? tableAnswerPoints(contentTables)
    : Number(document.getElementById(`qPoints_${draftId}`)?.value || 1);
  const options = Object.fromEntries(Array.from(document.querySelectorAll(`#questionOptions_${draftId} .question-option-input`)).map(input => [input.closest('[data-option-key]').dataset.optionKey, input.value.trim()]));

  if (document.getElementById(`optionLabelStyle_${draftId}`)?.value === 'roman') options.__optionLabelStyle = 'roman';

  const buildNumeric = () => {
    const answer = document.getElementById(`numericAnswer_${draftId}`)?.value.trim() || '';
    const tolerance = Number(document.getElementById(`numericTolerance_${draftId}`)?.value || 0);
    return { options: { answer, tolerance }, correctKeys: answer ? [answer] : [] };
  };

  const buildMatrix = () => {
    const columns = Array.from(document.querySelectorAll(`#matrixColumns_${draftId} .matrix-column-input`)).map(input => ({ id: input.dataset.columnId, label: input.value.trim() }));
    const rows = Array.from(document.querySelectorAll(`#matrixRows_${draftId} .matrix-row-item`)).map((rowEl, rowIndex) => {
      const rowId = rowEl.dataset.rowId || `r${rowIndex + 1}`;
      return {
        id: rowId,
        text: document.getElementById(`matrixRowText_${draftId}_${rowId}`)?.value.trim() || '',
        points: Number(rowEl.querySelector('.matrix-row-marks')?.value || 0)
      };
    });
    const correctKeys = rows.map(row => {
      const selected = document.querySelector(`input[name="matrixCorrect_${draftId}_${CSS.escape(row.id)}"]:checked`)?.value || '';
      return selected ? `${row.id}:${selected}` : '';
    }).filter(Boolean);
    return { options: { rows, columns }, correctKeys };
  };

  const buildScenario = () => {
    const parts = Array.from(document.querySelectorAll(`#scenarioParts_${draftId} .scenario-part-item`)).map((partEl, partIndex) => {
      const partId = partEl.dataset.partId || `p${partIndex + 1}`;
      const responseType = document.getElementById(`scenarioType_${draftId}_${partId}`)?.value || 'NUMERIC';
      return {
        id: partId,
        prompt: document.getElementById(`scenarioPrompt_${draftId}_${partId}`)?.value.trim() || '',
        responseType,
        ...(['SINGLE', 'MULTI'].includes(responseType) ? {
          choices: Array.from(partEl.querySelectorAll('[data-scenario-choice]'), field => field.value.trim()),
          correctChoices: Array.from(partEl.querySelectorAll('[data-scenario-correct]')).flatMap((field, index) => field.checked ? [String(index)] : [])
        } : {}),
        answer: document.getElementById(`scenarioAnswer_${draftId}_${partId}`)?.value.trim() || '',
        tolerance: Number(document.getElementById(`scenarioTolerance_${draftId}_${partId}`)?.value || 0),
        points: Number(document.getElementById(`scenarioPoints_${draftId}_${partId}`)?.value ?? 1)
      };
    });
    return {
      options: { parts },
      correctKeys: parts.filter(part => part.responseType === 'NUMERIC' && part.answer).map(part => `${part.id}:${part.answer}`)
    };
  };

  if (opts.allowPartial) {
    if (type === 'table') return { text, type, options: withQuestionContent({}), correctKeys: [], remark, imageData, remarkImageData, remarkVideoUrl, points };
    if (type === 'written') return { text, type, options: withQuestionContent({}), correctKeys: [], remark, imageData, remarkImageData, remarkVideoUrl, points };
    if (type === 'numeric') {
      const numeric = buildNumeric();
      numeric.options = withQuestionContent(numeric.options);
      return { text, type, ...numeric, remark, imageData, remarkImageData, remarkVideoUrl, points };
    }
    if (type === 'true_false') {
      const tfKey = document.querySelector(`input[name="tf_${draftId}"]:checked`)?.value || 'TRUE';
      return { text, type, options: withQuestionContent({ TRUE:'True', FALSE:'False' }), correctKeys: [tfKey], remark, imageData, remarkImageData, remarkVideoUrl, points };
    }
    if (type === 'matrix') {
      const matrix = buildMatrix();
      matrix.options = withQuestionContent(matrix.options);
      return { text, type, ...matrix, remark, imageData, remarkImageData, remarkVideoUrl, points };
    }
    if (type === 'scenario') {
      const scenario = buildScenario();
      scenario.options = withQuestionContent(scenario.options);
      return { text, type, ...scenario, remark, imageData, remarkImageData, remarkVideoUrl, points };
    }
    const optionKeys = Object.keys(answerOptionEntries(options));
    const correctKeys = type === 'single'
      ? [document.querySelector(`input[name="singleCorrect_${draftId}"]:checked`)?.value || optionKeys[0] || 'A']
      : optionKeys.filter(key => document.getElementById(`ck_${draftId}_${key}`)?.checked);
    return { text, type, options: withQuestionContent(options), correctKeys, remark, imageData, remarkImageData, remarkVideoUrl, points };
  }

  const label = caseId ? `Task ${index + 1}` : `Question ${questionDraftNumberOffset() + index + 1}`;
  if (text.length < 3 && !imageData && !(type === 'table' && contentTables.length > 0)) throw new Error(`${label}: enter question text, add a question photo, or add table content.`);
  if (!['table', 'scenario', 'matrix'].includes(type) && caseId && (!Number.isFinite(points) || Number(points.toFixed(2)) !== points || points < 0.01 || points > 100)) {
    throw new Error(`${label}: task marks must be from 0.01 to 100 with at most two decimal places.`);
  }
  if (!['table', 'scenario', 'matrix'].includes(type) && !caseId && (!Number.isInteger(points) || points < 1 || points > 100)) throw new Error(`${label}: marks must be a whole number from 1 to 100.`);
  if (type === 'table' && (!Number.isFinite(points) || points < 0.01 || points > 100)) throw new Error(`${label}: table answer marks must total from 0.01 to 100.`);

  if (type === 'table') {
    const answerCells = contentTables.flatMap(table => table.answerCells.map(cell => ({ ...cell, tableId: table.id })));
    if (!answerCells.length) throw new Error(`${label}: add at least one answer cell to the table.`);
    for (const cell of answerCells) {
      const tableIndex = contentTables.findIndex(table => table.id === cell.tableId);
      const cellLabel = `${label}, Table ${tableIndex + 1}, cell ${contentTableColumnLabel(cell.column)}${cell.row + 1}`;
      const invalid = message => Object.assign(new Error(`${cellLabel}: ${message}`), { tableCell: cell });
      if (!Number.isFinite(cell.weight) || cell.weight < 0) throw invalid('Enter zero or a positive mark.');
      if (Number(cell.weight.toFixed(2)) !== cell.weight) throw invalid('Use at most two decimal places for marks.');
      if (cell.weight === 0 && cell.type === 'number' && !cell.answer) continue;
      if (!cell.answer) throw invalid(cell.type === 'number'
        ? 'Enter the expected number, or set marks to 0 for a working cell.'
        : 'Select the correct dropdown answer.');
      if (cell.type === 'select' && (!cell.choices.length || !cell.choices.includes(cell.answer))) throw invalid('Select a correct answer from the dropdown choices.');
      if (cell.type === 'number' && (!Number.isFinite(Number(cell.answer)) || !Number.isFinite(cell.tolerance) || cell.tolerance < 0)) throw invalid('Enter a valid number and non-negative tolerance.');
    }
    return { text, type, options: withQuestionContent({}), correctKeys: [], remark, imageData, remarkImageData, remarkVideoUrl, points };
  }

  if (type === 'written') {
    return { text, type, options: withQuestionContent({}), correctKeys: [], remark, imageData, remarkImageData, remarkVideoUrl, points };
  }

  if (type === 'numeric') {
    const numeric = buildNumeric();
    if (!numeric.correctKeys[0] || Number.isNaN(Number(numeric.correctKeys[0]))) throw new Error(`${label}: enter a valid numeric answer.`);
    if (!Number.isFinite(numeric.options.tolerance) || numeric.options.tolerance < 0) throw new Error(`${label}: tolerance must be zero or greater.`);
    numeric.options = withQuestionContent(numeric.options);
    return { text, type, ...numeric, remark, imageData, remarkImageData, remarkVideoUrl, points };
  }

  if (type === 'true_false') {
    const correctKey = document.querySelector(`input[name="tf_${draftId}"]:checked`)?.value;
    if (!correctKey) throw new Error(`${label}: select whether the answer is True or False.`);
    return { text, type, options: withQuestionContent({ TRUE:'True', FALSE:'False' }), correctKeys: [correctKey], remark, imageData, remarkImageData, remarkVideoUrl, points };
  }

  if (type === 'matrix') {
    const matrix = buildMatrix();
    if (points < 0.01 || points > 100 || matrix.options.rows.some(row => !Number.isFinite(row.points) || row.points < 0 || Number(row.points.toFixed(2)) !== row.points)) throw new Error(`${label}: enter valid row marks with up to two decimal places and a total from 0.01 to 100.`);
    const emptyRows = matrix.options.rows.filter(row => !row.text);
    if (emptyRows.length) throw new Error(`${label}: fill every matrix row.`);
    if (matrix.options.columns.some(column => !column.label)) throw new Error(`${label}: fill every matrix column.`);
    if (matrix.correctKeys.length !== matrix.options.rows.length) throw new Error(`${label}: select one correct column for each matrix row.`);
    matrix.options = withQuestionContent(matrix.options);
    return { text, type, ...matrix, remark, imageData, remarkImageData, remarkVideoUrl, points };
  }

  if (type === 'scenario') {
    const scenario = buildScenario();
    if (!scenario.options.parts.length) throw new Error(`${label}: add at least one scenario part.`);
    scenario.options.parts.forEach((part, partIndex) => {
      if (part.choices) {
        if (part.choices.length < 2 || part.choices.some(choice => !choice)) throw new Error(`${label}, group ${partIndex + 1}: enter at least two complete choices.`);
        if (part.responseType === 'SINGLE' ? part.correctChoices.length !== 1 : part.correctChoices.length < 2) throw new Error(`${label}, group ${partIndex + 1}: select ${part.responseType === 'SINGLE' ? 'one correct choice' : 'at least two correct choices'}.`);
      } else if (!part.prompt) throw new Error(`${label}, part ${partIndex + 1}: enter a prompt.`);
      if (!Number.isFinite(part.points) || part.points < 0.01 || part.points > 100 || Number(part.points.toFixed(2)) !== part.points) throw new Error(`${label}, group ${partIndex + 1}: enter marks from 0.01 to 100 with at most two decimal places.`);
      if (part.responseType === 'NUMERIC' && (!part.answer || Number.isNaN(Number(part.answer)))) throw new Error(`${label}, part ${partIndex + 1}: enter a numeric answer.`);
    });
    const totalPoints = Number(formatMarks(scenario.options.parts.reduce((sum, part) => sum + part.points, 0)));
    if (totalPoints > 100) throw new Error(`${label}: group marks cannot exceed 100 in total.`);
    scenario.options = withQuestionContent(scenario.options);
    return { text, type, ...scenario, remark, imageData, remarkImageData, remarkVideoUrl, points: totalPoints };
  }

  const optionKeys = Object.keys(answerOptionEntries(options));
  if (optionKeys.length < 2) throw new Error(`${label}: add at least two answer options.`);
  const missingOptions = optionKeys.filter(key => !options[key]);
  if (missingOptions.length) throw new Error(`${label}: please fill option ${missingOptions.join(', ')}.`);

  let correctKeys = [];
  if (type === 'single') {
    const selected = document.querySelector(`input[name="singleCorrect_${draftId}"]:checked`)?.value;
    if (!selected) throw new Error(`${label}: choose the correct answer.`);
    correctKeys = [selected];
  } else {
    correctKeys = optionKeys.filter(key => document.getElementById(`ck_${draftId}_${key}`)?.checked);
    if (correctKeys.length < 2) throw new Error(`${label}: select at least 2 correct answers for a multi-answer question.`);
  }

  return { text, type, options: withQuestionContent(options), correctKeys, remark, imageData, remarkImageData, remarkVideoUrl, points };
}

function collectQuestionDraftValues(opts={}) {
  return questionDraftIds.map((draftId, index) => {
    try {
      if (!opts.allowPartial && ['imageData', 'caseImage', 'remarkImageData'].some(field =>
        document.getElementById(`${field}_${draftId}`)?.pendingImageFile)) {
        throw new Error('Wait for the image to finish processing before saving.');
      }
      return getDraftQuestionData(draftId, index, opts);
    } catch (error) {
      if (!opts.allowPartial) {
        showQuestionDraft(draftId, true);
        if (error.field) {
          error.field.closest('details')?.setAttribute('open', '');
          error.field.focus();
        }
        if (error.tableCell) {
          const { tableId, row, column } = error.tableCell;
          const list = document.getElementById(`contentTables_${draftId}`);
          const card = Array.from(list?.children || []).find(item => item.dataset.tableId === tableId);
          if (card) {
            const tableIndex = Number(card.dataset.tableIndex);
            openContentTableEditor(draftId, tableIndex, false, false, true);
            const key = contentTableCard(draftId, tableIndex)?.querySelector('[data-table-key]');
            if (key) {
              const notice = document.createElement('p');
              notice.setAttribute('role', 'alert');
              notice.textContent = error.message;
              key.prepend(notice);
              key.addEventListener('input', () => notice.remove(), { once: true });
              key.querySelector('tbody')?.rows[row]?.cells[column]?.querySelector('[data-key-answer]')?.focus();
            }
          }
        }
      }
      throw error;
    }
  });
}


function previewActiveQuestionDraft(wholeCase = false) {
  try {
    const index = questionDraftIds.indexOf(activeQuestionDraftId);
    if (index < 0) return;
    const activeDraft = getDraftQuestionData(activeQuestionDraftId, index, { allowPartial: true });
    const examId = document.getElementById('qExamAssign').value;
    const exam = getExams().find(item => item.id === examId);
    const caseId = activeDraft.options.__caseId;
    const drafts = wholeCase && caseId
      ? questionDraftIds.map((id, i) => ({ id, ...getDraftQuestionData(id, i, { allowPartial: true }) }))
      : [{ id: activeQuestionDraftId, ...activeDraft }];
    const previews = drafts.map(({ id, text, type, imageData, points, options }, draftIndex) => {
      const previewOptions = ['single', 'multi'].includes(type) ? answerOptionEntries(options) : {};
      if (options.__optionLabelStyle === 'roman') previewOptions.__optionLabelStyle = 'roman';
      if (options.__imageFollowUpText) previewOptions.__imageFollowUpText = options.__imageFollowUpText;
      if (options.__tablesFollowUpText) previewOptions.__tablesFollowUpText = options.__tablesFollowUpText;
      if (options.__sectionStart) previewOptions.__sectionStart = options.__sectionStart;
      if (wholeCase && options.__caseId) {
        previewOptions.__caseId = options.__caseId;
        if (draftIndex === 0) previewOptions.__sectionStart = document.getElementById('qAuthorSection')?.value || options.__sectionStart || 'B';
        if (options.__caseTitle) previewOptions.__caseTitle = options.__caseTitle;
        if (options.__caseBackground) previewOptions.__caseBackground = options.__caseBackground;
        if (options.__caseImage) previewOptions.__caseImage = options.__caseImage;
        if (options.__caseImageFollowUp) previewOptions.__caseImageFollowUp = options.__caseImageFollowUp;
      }
      if (type === 'matrix') Object.assign(previewOptions, { rows: options.rows, columns: options.columns });
      if (type === 'scenario') {
        previewOptions.parts = options.parts.map(({ id, prompt, responseType, points, choices }) => ({ id, prompt, responseType, points, choices }));
      }
      if (options.__contentTables) {
        const tables = !wholeCase && caseId && Object.hasOwn(options, '__caseTitle')
          ? options.__contentTables.filter(table => !(table.reference ?? !table.answerCells?.length))
          : options.__contentTables;
        previewOptions.__contentTables = tables.map(({ answerCells, ...table }) => ({
          ...table,
          answerCells: answerCells.map(({ row, column, type, choices }) => ({ row, column, type, choices }))
        }));
      }
      return { id, text, type, imageData, points, options: previewOptions };
    });
    showStudentPaperPreview(exam, previews);
  } catch (error) {
    showToast(error.message || 'Could not preview this draft.', 'error');
  }
}
