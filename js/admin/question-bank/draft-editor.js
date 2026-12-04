function renderQuestionDrafts(questions=[]) {
  const list = document.getElementById('questionDraftList');
  if (!list) return;
  list.innerHTML = questionDraftIds.map((draftId, index) => questionDraftTemplate(draftId, index + 1, questions[index] || {})).join('');
  questionDraftIds.forEach(draftId => {
    updateCorrectKeyUI(draftId);
    bindQuestionDraftEnterFlow(draftId);
  });
  list.oninput = event => {
    if (event.target.id.startsWith('qPoints_') || event.target.id.startsWith('scenarioPoints_') || event.target.matches('[data-editor-answer-weight]')) updateQuestionMarksSummary();
  };
  const saveBtn = document.getElementById('saveQuestionBtn');
  const editId = document.getElementById('editQuestionId')?.value;
  if (saveBtn) saveBtn.textContent = editId || questionDraftIds.length === 1 ? 'Save Question' : 'Save Questions';
  updateQuestionMarksSummary();
}

function useTableAnswers(draftId) {
  return Boolean(document.getElementById(`useTableAnswers_${draftId}`)?.checked);
}

function tableAnswerPoints(tables) {
  return Number(tables.flatMap(table => table.answerCells).reduce((sum, cell) => sum + Number(cell.weight || 0), 0).toFixed(2));
}

function formatMarks(value) {
  return String(Number(Number(value).toFixed(2)));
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
  const editedPoints = editId ? assignedPoints(exam?.questions?.find(question => question.id === editId) || {}) : 0;
  const drafts = questionDraftIds.reduce((sum, draftId) => {
    const type = useTableAnswers(draftId) ? 'table' : document.getElementById(`qType_${draftId}`)?.value;
    const points = type === 'scenario'
      ? Array.from(document.querySelectorAll(`#scenarioParts_${draftId} .scenario-part-item`)).reduce((partSum, part) => partSum + Number(document.getElementById(`scenarioPoints_${draftId}_${part.dataset.partId}`)?.value || 0), 0)
      : type === 'table'
        ? tableAnswerPoints(collectContentTablesFromDraft(draftId, { allowEmpty:true }))
        : Number(document.getElementById(`qPoints_${draftId}`)?.value || 0);
    return sum + points;
  }, 0);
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
}

function addQuestionDraft(question={}) {
  const draftId = `draft${++questionDraftCounter}`;
  questionDraftIds.push(draftId);
  renderQuestionDrafts([...collectQuestionDraftValues({ allowPartial:true }), question]);
  const targetId = `qText_${draftId}`;
  setTimeout(()=>focusField(targetId), 50);
}

function removeQuestionDraft(draftId) {
  if (questionDraftIds.length <= 1) return;
  const values = collectQuestionDraftValues({ allowPartial:true });
  const removeIndex = questionDraftIds.indexOf(draftId);
  questionDraftIds = questionDraftIds.filter(id => id !== draftId);
  values.splice(removeIndex, 1);
  renderQuestionDrafts(values);
}

function updateCorrectKeyUI(draftId) {
  const typeEl = document.getElementById(`qType_${draftId}`);
  const optionsEl = document.getElementById(`answerOptionsUI_${draftId}`);
  const singleEl = document.getElementById(`singleKeyUI_${draftId}`);
  const multiEl = document.getElementById(`multiKeyUI_${draftId}`);
  const writtenEl = document.getElementById(`writtenAnswerUI_${draftId}`);
  const trueFalseEl = document.getElementById(`trueFalseKeyUI_${draftId}`);
  const numericEl = document.getElementById(`numericKeyUI_${draftId}`);
  const matrixEl = document.getElementById(`matrixKeyUI_${draftId}`);
  const scenarioEl = document.getElementById(`scenarioKeyUI_${draftId}`);
  const marksField = document.getElementById(`qPoints_${draftId}`)?.closest('.input-group');
  const tableMarksNote = document.getElementById(`tableMarksNote_${draftId}`);
  const setupHeading = typeEl?.closest('.question-editor-block')?.querySelector('[data-answer-setup-heading]');
  const setupDescription = typeEl?.closest('.question-editor-block')?.querySelector('[data-answer-setup-description]');
  const tableMode = document.getElementById(`useTableAnswers_${draftId}`);
  const tableModeField = document.getElementById(`tableAnswerMode_${draftId}`);
  const tableModeOn = Boolean(tableMode?.checked);
  const type = tableModeOn ? 'table' : typeEl?.value;
  const hasTables = Boolean(document.querySelector(`#contentTables_${draftId} .content-table-card`));
  if (!typeEl || !singleEl || !multiEl || !writtenEl || !trueFalseEl || !optionsEl || !numericEl || !matrixEl || !scenarioEl) return;
  tableModeField?.classList.toggle('is-hidden', !hasTables);
  typeEl.closest('.input-group').style.display = tableModeOn ? 'none' : '';
  singleEl.style.display = type === 'single' ? 'block' : 'none';
  multiEl.style.display = type === 'multi' ? 'block' : 'none';
  trueFalseEl.style.display = type === 'true_false' ? 'block' : 'none';
  numericEl.style.display = type === 'numeric' ? 'block' : 'none';
  matrixEl.style.display = type === 'matrix' ? 'block' : 'none';
  scenarioEl.style.display = type === 'scenario' ? 'block' : 'none';
  writtenEl.style.display = type === 'written' ? 'flex' : 'none';
  optionsEl.style.display = (type === 'single' || type === 'multi') ? 'block' : 'none';
  if (marksField) marksField.style.display = tableModeOn ? 'none' : '';
  tableMarksNote?.classList.toggle('is-hidden', !tableModeOn);
  if (setupHeading) setupHeading.textContent = tableModeOn ? 'Table answers' : 'Answer setup';
  if (setupDescription) setupDescription.textContent = tableModeOn
    ? 'Set answer types, correct answers, and marks directly in the table cells.'
    : 'Choose how students will respond and mark the correct answer.';
  document.querySelectorAll(`#scenarioParts_${draftId} .scenario-part-item`).forEach(item => {
    toggleScenarioPartAnswer(draftId, item.dataset.partId);
  });
  updateQuestionMarksSummary();
}

function toggleQuestionTableAnswerMode(toggle, draftId) {
  updateCorrectKeyUI(draftId);
}

function addMatrixRow(draftId) {
  const rowsEl = document.getElementById(`matrixRows_${draftId}`);
  if (!rowsEl) return;
  const rowId = `r${rowsEl.children.length + 1}_${Math.floor(Math.random() * 10000)}`;
  const columns = Array.from(document.querySelectorAll(`#matrixColumns_${draftId} .matrix-column-input`)).map(input => ({ id: input.dataset.columnId, label: input.value.trim() }));
  rowsEl.insertAdjacentHTML('beforeend', matrixRowTemplate(draftId, { id: rowId, text: '' }, rowsEl.children.length, columns, ''));
}

function removeMatrixRow(draftId, rowId) {
  const rowsEl = document.getElementById(`matrixRows_${draftId}`);
  const rowEl = Array.from(rowsEl?.children || []).find(child => child.dataset.rowId === rowId);
  if (rowEl && rowsEl.children.length > 1) rowEl.remove();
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
  partsEl.insertAdjacentHTML('beforeend', scenarioPartTemplate(draftId, { id: partId, prompt: '', responseType: 'NUMERIC', points: 1, tolerance: 0 }, partsEl.children.length));
  toggleScenarioPartAnswer(draftId, partId);
  updateQuestionMarksSummary();
}

function removeScenarioPart(draftId, partId) {
  const partsEl = document.getElementById(`scenarioParts_${draftId}`);
  const partEl = Array.from(partsEl?.children || []).find(child => child.dataset.partId === partId);
  if (partEl && partsEl.children.length > 1) partEl.remove();
  updateQuestionMarksSummary();
}

function toggleScenarioPartAnswer(draftId, partId) {
  const type = document.getElementById(`scenarioType_${draftId}_${partId}`)?.value || 'NUMERIC';
  const answerWrap = document.getElementById(`scenarioAnswerWrap_${draftId}_${partId}`);
  const toleranceWrap = document.getElementById(`scenarioToleranceWrap_${draftId}_${partId}`);
  const showNumeric = type === 'NUMERIC';
  if (answerWrap) answerWrap.style.display = showNumeric ? 'block' : 'none';
  if (toleranceWrap) toleranceWrap.style.display = showNumeric ? 'block' : 'none';
}

function collectContentTablesFromDraft(draftId, opts={}) {
  return Array.from(document.querySelectorAll(`#contentTables_${draftId} .content-table-card`)).map((card, tableIndex) => {
    const columns = Array.from(card.querySelectorAll('.content-table-column')).map(input => input.value.trim() || `Column ${Number(input.dataset.columnIndex || 0) + 1}`);
    const rowElements = Array.from(card.querySelectorAll('tbody tr'));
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
      id: card.dataset.tableId || `table${tableIndex + 1}_${Math.floor(Math.random() * 10000)}`,
      caption: card.querySelector('.content-table-caption')?.value.trim() || '',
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
    return hasCaption || hasCell || table.answerCells.length > 0;
  });
}

function renderContentTablesForDraft(draftId, tables) {
  const list = document.getElementById(`contentTables_${draftId}`);
  if (!list) return;
  list.innerHTML = tables.length
    ? tables.map((table, index) => contentTableEditorTemplate(draftId, table, index)).join('')
    : contentTableEmptyTemplate(draftId);
  updateCorrectKeyUI(draftId);
}

function addContentTable(draftId) {
  const tables = collectContentTablesFromDraft(draftId, { allowEmpty:true });
  const tableIndex = tables.length;
  tables.push({
    id: `table${tables.length + 1}_${Math.floor(Math.random() * 10000)}`,
    caption: '',
    columns: ['Particulars', 'Amount'],
    rows: [['', '']]
  });
  renderContentTablesForDraft(draftId, tables);
  requestAnimationFrame(() => document.querySelector(`#contentTables_${draftId} .content-table-card[data-table-index="${tableIndex}"] .content-table-cell`)?.focus());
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
  table.columns.push(`Column ${table.columns.length + 1}`);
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
  const remarkVideoUrl = document.getElementById(`remarkVideoData_${draftId}`)?.value || '';
  const type = useTableAnswers(draftId) ? 'table' : normalizeQuestionType(document.getElementById(`qType_${draftId}`)?.value || 'single');
  const contentTables = collectContentTablesFromDraft(draftId);
  const points = type === 'table'
    ? tableAnswerPoints(contentTables)
    : Number(document.getElementById(`qPoints_${draftId}`)?.value || 1);
  const options = Object.fromEntries(Array.from(document.querySelectorAll(`#questionOptions_${draftId} .question-option-input`)).map(input => [input.closest('[data-option-key]').dataset.optionKey, input.value.trim()]));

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
        text: document.getElementById(`matrixRowText_${draftId}_${rowId}`)?.value.trim() || ''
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
        answer: document.getElementById(`scenarioAnswer_${draftId}_${partId}`)?.value.trim() || '',
        tolerance: Number(document.getElementById(`scenarioTolerance_${draftId}_${partId}`)?.value || 0),
        points: Number(document.getElementById(`scenarioPoints_${draftId}_${partId}`)?.value || 1)
      };
    });
    return {
      options: { parts },
      correctKeys: parts.filter(part => part.responseType === 'NUMERIC' && part.answer).map(part => `${part.id}:${part.answer}`)
    };
  };

  if (opts.allowPartial) {
    if (type === 'table') return { text, type, options: attachContentTables({}, contentTables), correctKeys: [], remark, imageData, remarkImageData, remarkVideoUrl, points };
    if (type === 'written') return { text, type, options: attachContentTables({}, contentTables), correctKeys: [], remark, imageData, remarkImageData, remarkVideoUrl, points };
    if (type === 'numeric') {
      const numeric = buildNumeric();
      numeric.options = attachContentTables(numeric.options, contentTables);
      return { text, type, ...numeric, remark, imageData, remarkImageData, remarkVideoUrl, points };
    }
    if (type === 'true_false') {
      const tfKey = document.querySelector(`input[name="tf_${draftId}"]:checked`)?.value || 'TRUE';
      return { text, type, options: attachContentTables({ TRUE:'True', FALSE:'False' }, contentTables), correctKeys: [tfKey], remark, imageData, remarkImageData, remarkVideoUrl, points };
    }
    if (type === 'matrix') {
      const matrix = buildMatrix();
      matrix.options = attachContentTables(matrix.options, contentTables);
      return { text, type, ...matrix, remark, imageData, remarkImageData, remarkVideoUrl, points };
    }
    if (type === 'scenario') {
      const scenario = buildScenario();
      scenario.options = attachContentTables(scenario.options, contentTables);
      return { text, type, ...scenario, remark, imageData, remarkImageData, remarkVideoUrl, points };
    }
    const optionKeys = Object.keys(options);
    const correctKeys = type === 'single'
      ? [document.getElementById(`correctKeySingle_${draftId}`)?.value || optionKeys[0] || 'A']
      : optionKeys.filter(key => document.getElementById(`ck_${draftId}_${key}`)?.checked);
    return { text, type, options: attachContentTables(options, contentTables), correctKeys, remark, imageData, remarkImageData, remarkVideoUrl, points };
  }

  const label = `Question ${index + 1}`;
  if (text.length < 3 && !imageData && !(type === 'table' && contentTables.length > 0)) throw new Error(`${label}: enter question text, add a question photo, or add table content.`);
  if (type !== 'table' && (!Number.isInteger(points) || points < 1 || points > 100)) throw new Error(`${label}: marks must be a whole number from 1 to 100.`);
  if (type === 'table' && (!Number.isFinite(points) || points < 0.01 || points > 100)) throw new Error(`${label}: table answer marks must total from 0.01 to 100.`);

  if (type === 'table') {
    const answerCells = contentTables.flatMap(table => table.answerCells.map(cell => ({ ...cell, tableId: table.id })));
    if (!answerCells.length) throw new Error(`${label}: add at least one answer cell to the table.`);
    for (const [cellIndex, cell] of answerCells.entries()) {
      if (!Number.isFinite(cell.weight) || cell.weight <= 0) throw new Error(`${label}: table answer ${cellIndex + 1} needs a mark weight above zero.`);
      if (Number(cell.weight.toFixed(2)) !== cell.weight) throw new Error(`${label}: table answer ${cellIndex + 1} marks can have up to two decimal places.`);
      if (!cell.answer) throw new Error(`${label}: enter the correct answer for table answer ${cellIndex + 1}.`);
      if (cell.type === 'select' && (!cell.choices.length || !cell.choices.includes(cell.answer))) throw new Error(`${label}: add the correct answer to the dropdown choices for table answer ${cellIndex + 1}.`);
      if (cell.type === 'number' && (!Number.isFinite(Number(cell.answer)) || !Number.isFinite(cell.tolerance) || cell.tolerance < 0)) throw new Error(`${label}: enter a valid number and non-negative tolerance for table answer ${cellIndex + 1}.`);
    }
    return { text, type, options: attachContentTables({}, contentTables), correctKeys: [], remark, imageData, remarkImageData, remarkVideoUrl, points };
  }

  if (type === 'written') {
    return { text, type, options: attachContentTables({}, contentTables), correctKeys: [], remark, imageData, remarkImageData, remarkVideoUrl, points };
  }

  if (type === 'numeric') {
    const numeric = buildNumeric();
    if (!numeric.correctKeys[0] || Number.isNaN(Number(numeric.correctKeys[0]))) throw new Error(`${label}: enter a valid numeric answer.`);
    if (!Number.isFinite(numeric.options.tolerance) || numeric.options.tolerance < 0) throw new Error(`${label}: tolerance must be zero or greater.`);
    numeric.options = attachContentTables(numeric.options, contentTables);
    return { text, type, ...numeric, remark, imageData, remarkImageData, remarkVideoUrl, points };
  }

  if (type === 'true_false') {
    const correctKey = document.querySelector(`input[name="tf_${draftId}"]:checked`)?.value;
    if (!correctKey) throw new Error(`${label}: select whether the answer is True or False.`);
    return { text, type, options: attachContentTables({ TRUE:'True', FALSE:'False' }, contentTables), correctKeys: [correctKey], remark, imageData, remarkImageData, remarkVideoUrl, points };
  }

  if (type === 'matrix') {
    const matrix = buildMatrix();
    const emptyRows = matrix.options.rows.filter(row => !row.text);
    if (emptyRows.length) throw new Error(`${label}: fill every matrix row.`);
    if (matrix.options.columns.some(column => !column.label)) throw new Error(`${label}: fill every matrix column.`);
    if (matrix.correctKeys.length !== matrix.options.rows.length) throw new Error(`${label}: select one correct column for each matrix row.`);
    matrix.options = attachContentTables(matrix.options, contentTables);
    return { text, type, ...matrix, remark, imageData, remarkImageData, remarkVideoUrl, points };
  }

  if (type === 'scenario') {
    const scenario = buildScenario();
    if (!scenario.options.parts.length) throw new Error(`${label}: add at least one scenario part.`);
    scenario.options.parts.forEach((part, partIndex) => {
      if (!part.prompt) throw new Error(`${label}, part ${partIndex + 1}: enter a prompt.`);
      if (!Number.isInteger(part.points) || part.points < 1) throw new Error(`${label}, part ${partIndex + 1}: marks must be at least 1.`);
      if (part.responseType === 'NUMERIC' && (!part.answer || Number.isNaN(Number(part.answer)))) throw new Error(`${label}, part ${partIndex + 1}: enter a numeric answer.`);
    });
    const totalPoints = scenario.options.parts.reduce((sum, part) => sum + Number(part.points || 1), 0);
    scenario.options = attachContentTables(scenario.options, contentTables);
    return { text, type, ...scenario, remark, imageData, remarkImageData, remarkVideoUrl, points: totalPoints };
  }

  const optionKeys = Object.keys(options);
  if (optionKeys.length < 2) throw new Error(`${label}: add at least two answer options.`);
  const missingOptions = optionKeys.filter(key => !options[key]);
  if (missingOptions.length) throw new Error(`${label}: please fill option ${missingOptions.join(', ')}.`);

  let correctKeys = [];
  if (type === 'single') {
    correctKeys = [document.getElementById(`correctKeySingle_${draftId}`).value];
  } else {
    correctKeys = optionKeys.filter(key => document.getElementById(`ck_${draftId}_${key}`)?.checked);
    if (correctKeys.length < 2) throw new Error(`${label}: select at least 2 correct answers for a multi-answer question.`);
  }

  return { text, type, options: attachContentTables(options, contentTables), correctKeys, remark, imageData, remarkImageData, remarkVideoUrl, points };
}

function collectQuestionDraftValues(opts={}) {
  return questionDraftIds.map((draftId, index) => getDraftQuestionData(draftId, index, opts));
}

