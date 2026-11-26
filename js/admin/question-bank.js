// ===================== QUESTION BANK =====================
let qFilter = '';
let questionDraftIds = [];
let questionDraftCounter = 0;
let questionSaveInFlight = false;

function populateExamDropdowns() {
  const exams = getExams();
  const opts = exams.map(e=>`<option value="${e.id}">${e.title}</option>`).join('');

  const assignEl = document.getElementById('qExamAssign');
  if (assignEl && assignEl.tagName === 'SELECT') assignEl.innerHTML = '<option value="">— Select an exam —</option>'+opts;

  const gradeEl = document.getElementById('gradeExamSelect');
  if (gradeEl) gradeEl.innerHTML = opts;
}

function openQuestionFolder(examId) {
  showPage('questionbank', document.querySelectorAll('.nav-item')[2]);
  filterQuestions(examId);
}

function closeQuestionFolderView() {
  qFilter = '';
  renderQuestionBank();
}

function addQuestionsForExam(examId) {
  qFilter = examId;
  renderQuestionBank();
  openQuestionModal(examId);
}

function questionFolderCard(exam) {
  const count = exam.questions.length;
  const duration = exam.timerEnabled === false ? 'No timer' : `${exam.duration} min`;
  return `<article class="question-folder-card" role="button" tabindex="0" aria-label="Open exam folder: ${escapeAttr(exam.title)}" onclick="openQuestionFolder('${exam.id}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openQuestionFolder('${exam.id}')}">
    <div class="question-folder-card-head">
      <div class="question-folder-card-icon">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
      </div>
      ${statusBadge(exam.status)}
    </div>
    <div class="question-folder-card-title">${escapeHTML(exam.title)}</div>
    <div class="question-folder-card-meta">${escapeHTML(exam.subject)} · ${duration} · ${Number(exam.totalMarks || 100)} marks</div>
    <div class="question-folder-card-stats">
      <span>${count} question${count!==1?'s':''}</span>
      <span>${exam.reviewEnabled ? 'Review open' : 'Review closed'}</span>
    </div>
  </article>`;
}

function renderQuestionBank() {
  populateExamDropdowns();
  const exams = getExams();
  if (qFilter && !exams.some(e=>e.id===qFilter)) qFilter = '';

  const selectedExam = exams.find(e=>e.id===qFilter);
  const filtered = selectedExam ? selectedExam.questions.map(q => ({
    ...q,
    examTitle:selectedExam.title,
    examId:selectedExam.id,
    examStatus:selectedExam.status
  })) : [];

  const folderList = document.getElementById('questionFolderList');
  const folderCount = document.getElementById('qFolderCount');
  const layout = document.getElementById('questionBankLayout');
  const gallery = document.getElementById('questionFolderGallery');
  const tableCard = document.getElementById('questionTableCard');
  const backBtn = document.getElementById('qBackToFoldersBtn');
  if (folderCount) folderCount.textContent = `${exams.length}`;
  if (layout) layout.classList.toggle('folder-open', Boolean(selectedExam));
  if (folderList) {
    folderList.innerHTML = exams.map(e => {
      const active = e.id === qFilter ? 'active' : '';
      return `<button class="question-folder ${active}" onclick="filterQuestions('${e.id}')">
        <span class="question-folder-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
        </span>
        <span class="question-folder-copy">
          <span class="question-folder-title">${e.title}</span>
          <span class="question-folder-meta">${e.subject} · ${e.questions.length} question${e.questions.length!==1?'s':''}</span>
        </span>
        ${statusBadge(e.status)}
      </button>`;
    }).join('') || `<div class="question-folder-empty">
      No exam folders yet.
      <button class="btn btn-primary btn-sm" onclick="showPage('exams',document.querySelectorAll('.nav-item')[1]);openExamModal()">Create exam</button>
    </div>`;
  }
  if (gallery) {
    gallery.style.display = selectedExam ? 'none' : 'grid';
    gallery.innerHTML = exams.length
      ? exams.map(questionFolderCard).join('')
      : `<div class="question-folder-gallery-empty">
        <div class="question-folder-card-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
        </div>
        <h3>No exam folders yet</h3>
        <p>Create an exam first, then add questions continuously inside that folder.</p>
        <button class="btn btn-primary btn-sm" onclick="showPage('exams',document.querySelectorAll('.nav-item')[1]);openExamModal()">Create Paper</button>
      </div>`;
  }
  if (tableCard) tableCard.style.display = selectedExam ? 'table' : 'none';
  if (backBtn) backBtn.style.display = selectedExam ? 'inline-flex' : 'none';

  const titleEl = document.getElementById('qSelectedExamTitle');
  const metaEl = document.getElementById('qSelectedExamMeta');
  const addBtn = document.getElementById('qBankAddBtn');
  const editExamBtn = document.getElementById('qEditExamBtn');
  const deleteExamBtn = document.getElementById('qDeleteExamBtn');
  const countEl = document.getElementById('qBankCount');
  if (titleEl) titleEl.textContent = selectedExam ? selectedExam.title : 'Exam folders';
  if (metaEl) metaEl.textContent = selectedExam
    ? `${selectedExam.subject} · ${selectedExam.timerEnabled === false ? 'No timer' : `${selectedExam.duration} min`} · ${Number(selectedExam.totalMarks || 100)} marks · pass ${Number(selectedExam.passMarks || 40)} · ${selectedExam.status}`
    : 'Select an examination folder to view and manage its questions.';
  [addBtn, editExamBtn, deleteExamBtn, countEl].forEach(el => {
    if (el) el.style.display = selectedExam ? '' : 'none';
  });
  if (addBtn) addBtn.disabled = !selectedExam;
  if (editExamBtn) editExamBtn.disabled = !selectedExam;
  if (deleteExamBtn) deleteExamBtn.disabled = !selectedExam;
  if (countEl) countEl.textContent = `${filtered.length} question${filtered.length!==1?'s':''}`;

  const tbody = document.getElementById('questionBankRows');
  if (!tbody) return;
  if (!selectedExam) {
    tbody.innerHTML = '<tr><td colspan="7" class="table-empty-lg">Create an exam folder before adding questions.</td></tr>';
    return;
  }
  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="table-empty-lg">No questions in this exam yet. Click "+ Add Question" to build this paper.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map((q,i) => {
    const type = normalizeQuestionType(q.type);
    const typeMeta = questionTypeMeta(type);
    const correctDisplay = correctAnswerSummary(q);
    const optionsDisplay = optionSummary(q);
    return `<tr>
      <td class="mono-muted">${i+1}</td>
      <td class="question-text-cell">
        <div class="question-text-line">${formatQuestionText(q.text)}</div>
        ${q.imageData ? '<div class="question-asset-note">Question image attached</div>' : ''}
        <div class="question-options-line">${optionsDisplay}</div>
      </td>
      <td><span class="badge ${typeMeta.badgeClass}">${typeMeta.label}</span></td>
      <td><span class="badge badge-grey">${Number(q.points || 1)} mark${Number(q.points || 1)!==1?'s':''}</span></td>
      <td>
        <span class="correct-key-pill">${correctDisplay}</span>
        <span class="admin-only-note">admin only</span>
      </td>
      <td class="question-remark-cell">
        ${q.remark
          ? `<span class="question-remark-preview" title="${q.remark}">${q.remark.substr(0,50)}…</span>`
          : '<span class="question-no-remark">No remark</span>'}
        ${q.remarkImageData ? '<span class="question-asset-note">Review image attached</span>' : ''}
        ${q.remarkVideoUrl ? '<span class="question-asset-note">Review video attached</span>' : ''}
      </td>
      <td class="row-actions">
        <button class="btn btn-ghost btn-sm" onclick="openEditQuestion('${q.examId}','${q.id}')">Edit</button>
        <button class="btn btn-ghost btn-sm force-logout-btn" onclick="deleteQuestion('${q.examId}','${q.id}')">Delete</button>
      </td>
    </tr>`;
  }).join('');
}

function filterQuestions(val) {
  qFilter = val;
  renderQuestionBank();
}

function normalizeQuestionType(type) {
  const value = String(type || 'single').toLowerCase();
  return value === 'true_false' || value === 'true-false' ? 'true_false' : value;
}

function questionTypeMeta(type) {
  const normalized = normalizeQuestionType(type);
  if (normalized === 'multi') return { label:'Multi', badgeClass:'badge-blue' };
  if (normalized === 'written') return { label:'Written', badgeClass:'badge-amber' };
  if (normalized === 'true_false') return { label:'True/False', badgeClass:'badge-green' };
  if (normalized === 'numeric') return { label:'Numeric', badgeClass:'badge-blue' };
  if (normalized === 'matrix') return { label:'Matrix', badgeClass:'badge-green' };
  if (normalized === 'scenario') return { label:'Scenario', badgeClass:'badge-amber' };
  return { label:'Single', badgeClass:'badge-grey' };
}

function optionSummary(question) {
  const type = normalizeQuestionType(question.type);
  const options = question.options || {};
  const contentTableCount = questionContentTables(question).length;
  const tableNote = contentTableCount ? ` · ${contentTableCount} question table${contentTableCount!==1?'s':''}` : '';
  if (type === 'written') return `Student writes an answer${tableNote}`;
  if (type === 'numeric') return `Numeric answer${options.tolerance ? ` · tolerance ${options.tolerance}` : ''}${tableNote}`;
  if (type === 'matrix') {
    const rows = Array.isArray(options.rows) ? options.rows.length : 0;
    const columns = Array.isArray(options.columns) ? options.columns.map(column => column.label).filter(Boolean).join(' / ') : '';
    return `${rows} row${rows!==1?'s':''}${columns ? ` · ${columns}` : ''}${tableNote}`;
  }
  if (type === 'scenario') {
    const parts = Array.isArray(options.parts) ? options.parts.length : 0;
    return `${parts} answer part${parts!==1?'s':''}${tableNote}`;
  }
  const answerOptions = Object.entries(answerOptionEntries(options)).map(([k,v])=>`${k}: ${v}`).join(' · ');
  return `${answerOptions}${tableNote}`;
}

function correctAnswerSummary(question) {
  const type = normalizeQuestionType(question.type);
  if (type === 'written') return 'Manual review';
  if (type === 'numeric') return question.correctKeys?.[0] || question.options?.answer || '—';
  if (type === 'matrix') return `${(question.correctKeys || []).length} row answer${(question.correctKeys || []).length!==1?'s':''}`;
  if (type === 'scenario') return 'Per part';
  return (question.correctKeys || []).join(', ');
}

function matrixRows(options={}) {
  const rows = Array.isArray(options.rows) ? options.rows : [];
  return rows.length ? rows : [
    { id: 'r1', text: '' },
    { id: 'r2', text: '' }
  ];
}

function matrixColumns(options={}) {
  const columns = Array.isArray(options.columns) ? options.columns : [];
  return columns.length ? columns : [
    { id: 'c1', label: 'True' },
    { id: 'c2', label: 'False' }
  ];
}

function scenarioParts(options={}) {
  const parts = Array.isArray(options.parts) ? options.parts : [];
  return parts.length ? parts : [
    { id: 'p1', prompt: '', responseType: 'NUMERIC', answer: '', tolerance: 0, points: 1 },
    { id: 'p2', prompt: '', responseType: 'NUMERIC', answer: '', tolerance: 0, points: 1 }
  ];
}

function questionContentTables(questionOrOptions={}) {
  const source = questionOrOptions?.options || questionOrOptions || {};
  const tables = Array.isArray(source.__contentTables) ? source.__contentTables : [];
  return tables
    .map((table, index) => ({
      id: table.id || `table${index + 1}`,
      caption: String(table.caption || ''),
      columns: Array.isArray(table.columns) && table.columns.length ? table.columns.map(column => String(column || '')) : ['Particulars', 'Amount'],
      rows: Array.isArray(table.rows) && table.rows.length
        ? table.rows.map(row => Array.isArray(row) ? row.map(cell => String(cell || '')) : [])
        : [['', '']]
    }))
    .filter(table => table.columns.length && table.rows.length);
}

function answerOptionEntries(options={}) {
  return Object.fromEntries(Object.entries(options || {}).filter(([key]) => !String(key).startsWith('__')));
}

function attachContentTables(options={}, tables=[]) {
  const cleanOptions = answerOptionEntries(options);
  return tables.length ? { ...cleanOptions, __contentTables: tables } : cleanOptions;
}

function contentTableEditorTemplate(draftId, table, tableIndex) {
  const columns = table.columns.length ? table.columns : ['Particulars', 'Amount'];
  const rows = table.rows.length ? table.rows : [['', '']];
  return `<div class="content-table-card" data-table-index="${tableIndex}" data-table-id="${escapeAttr(table.id || `table${tableIndex + 1}`)}">
    <div class="content-table-head">
      <div class="content-table-title-group">
        <div class="content-table-title">Table ${tableIndex + 1}</div>
        <input class="input-field content-table-caption" value="${escapeAttr(table.caption || '')}" placeholder="Optional table title" onkeydown="handleContentTableEnter(event)">
      </div>
      <div class="content-table-actions">
        <button class="btn btn-ghost btn-sm" type="button" onclick="addContentTableColumn('${draftId}',${tableIndex})">Add Column</button>
        <button class="btn btn-ghost btn-sm" type="button" onclick="addContentTableRow('${draftId}',${tableIndex})">Add Row</button>
        <button class="btn btn-ghost btn-sm force-logout-btn" type="button" onclick="removeContentTable('${draftId}',${tableIndex})">Remove</button>
      </div>
    </div>
    <div class="content-table-scroll">
      <table class="content-table-editor">
        <thead>
          <tr>${columns.map((column, columnIndex) => `<th>
            <div class="content-table-heading-cell">
              <input class="input-field content-table-column" data-column-index="${columnIndex}" value="${escapeAttr(column)}" placeholder="Column ${columnIndex + 1}" onkeydown="handleContentTableEnter(event)">
              ${columns.length > 1 ? `<button class="content-table-remove-cell" type="button" onclick="removeContentTableColumn('${draftId}',${tableIndex},${columnIndex})" title="Remove column">×</button>` : ''}
            </div>
          </th>`).join('')}<th class="content-table-control-col"></th></tr>
        </thead>
        <tbody>
          ${rows.map((row, rowIndex) => `<tr data-row-index="${rowIndex}">
            ${columns.map((_, columnIndex) => `<td><input class="input-field content-table-cell" data-column-index="${columnIndex}" value="${escapeAttr(row[columnIndex] || '')}" placeholder="Cell" onkeydown="handleContentTableEnter(event)"></td>`).join('')}
            <td class="content-table-row-action">${rows.length > 1 ? `<button class="content-table-remove-cell" type="button" onclick="removeContentTableRow('${draftId}',${tableIndex},${rowIndex})" title="Remove row">×</button>` : ''}</td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>
  </div>`;
}

function handleContentTableEnter(event) {
  if (event.key !== 'Enter' || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
  const current = event.target;
  const card = current?.closest?.('.content-table-card');
  if (!card) return;
  const fields = Array.from(card.querySelectorAll('.content-table-caption, .content-table-column, .content-table-cell'))
    .filter(field => !field.disabled && field.offsetParent !== null);
  const index = fields.indexOf(current);
  if (index < 0) return;
  event.preventDefault();
  const next = fields[index + 1];
  if (next) {
    next.focus();
    next.select?.();
  } else {
    const tableIndex = Number(card.dataset.tableIndex || 0);
    const draftId = card.closest('.content-table-list')?.id?.replace('contentTables_', '');
    if (draftId) {
      addContentTableRow(draftId, tableIndex);
      requestAnimationFrame(() => {
        const refreshedCard = document.getElementById(`contentTables_${draftId}`)?.querySelector(`.content-table-card[data-table-index="${tableIndex}"]`);
        const lastRowFirstCell = refreshedCard?.querySelector('tbody tr:last-child .content-table-cell');
        lastRowFirstCell?.focus();
      });
    }
  }
}

function questionContentTablesTemplate(draftId, question={}) {
  const tables = questionContentTables(question);
  return `<div class="question-content-table-panel">
    <div class="question-content-table-head">
      <div>
        <div class="options-editor-label">Question tables</div>
        <p class="advanced-panel-note">Build structured tables for accounting data, statements, workings, or case information.</p>
      </div>
      <button class="btn btn-ghost btn-sm" type="button" onclick="addContentTable('${draftId}')">Add Table</button>
    </div>
    <div id="contentTables_${draftId}" class="content-table-list">
      ${tables.length ? tables.map((table, index) => contentTableEditorTemplate(draftId, table, index)).join('') : contentTableEmptyTemplate(draftId)}
    </div>
  </div>`;
}

function contentTableEmptyTemplate(draftId) {
  return `<button class="content-table-empty" type="button" onclick="addContentTable('${draftId}')">
    <span class="content-table-empty-icon">+</span>
    <span>
      <strong>Create a question table</strong>
      <small>Use it for accounting layouts, statement grids, workings, or case data.</small>
    </span>
  </button>`;
}

function numericAnswerTemplate(draftId, question={}) {
  const options = question.options || {};
  const answer = options.answer || question.correctKeys?.[0] || '';
  const tolerance = options.tolerance || 0;
  return `<div id="numericKeyUI_${draftId}" class="advanced-answer-panel is-hidden">
    <div class="options-editor-label">Numeric answer</div>
    <div class="advanced-grid two">
      <div class="input-group">
        <label class="input-label">Correct number *</label>
        <input class="input-field" id="numericAnswer_${draftId}" type="number" step="any" value="${escapeAttr(answer)}" placeholder="Example: 12500">
      </div>
      <div class="input-group">
        <label class="input-label">Accepted tolerance</label>
        <input class="input-field" id="numericTolerance_${draftId}" type="number" step="any" min="0" value="${escapeAttr(tolerance)}" placeholder="0">
      </div>
    </div>
  </div>`;
}

function matrixAnswerTemplate(draftId, question={}) {
  const options = question.options || {};
  const rows = matrixRows(options);
  const columns = matrixColumns(options);
  const correct = new Map((question.correctKeys || []).map(item => String(item).split(':')).filter(parts => parts.length >= 2).map(([rowId, columnId]) => [rowId, columnId]));
  return `<div id="matrixKeyUI_${draftId}" class="advanced-answer-panel is-hidden">
    <div class="advanced-panel-head">
      <div>
        <div class="options-editor-label">Matrix table</div>
        <p class="advanced-panel-note">Use this for True/False, Debit/Credit, or classification questions.</p>
      </div>
      <button class="btn btn-outline btn-sm" type="button" onclick="addMatrixRow('${draftId}')">+ Row</button>
    </div>
    <div class="advanced-grid two matrix-column-editor">
      <div class="input-group"><label class="input-label">Column 1</label><input class="input-field" id="matrixCol_${draftId}_c1" value="${escapeAttr(columns[0]?.label || 'True')}"></div>
      <div class="input-group"><label class="input-label">Column 2</label><input class="input-field" id="matrixCol_${draftId}_c2" value="${escapeAttr(columns[1]?.label || 'False')}"></div>
    </div>
    <div class="matrix-row-editor" id="matrixRows_${draftId}">
      ${rows.map((row, index) => matrixRowTemplate(draftId, row, index, columns, correct.get(row.id))).join('')}
    </div>
  </div>`;
}

function matrixRowTemplate(draftId, row, index, columns, selectedColumnId) {
  const rowId = row.id || `r${index + 1}`;
  return `<div class="matrix-row-item" data-row-id="${escapeAttr(rowId)}">
    <div class="input-group matrix-row-text">
      <label class="input-label">Statement ${index + 1}</label>
      <input class="input-field" id="matrixRowText_${draftId}_${rowId}" value="${escapeAttr(row.text || '')}" placeholder="Write statement or row label">
    </div>
    <div class="matrix-row-correct">
      ${(columns || []).slice(0, 2).map((column, colIndex) => {
        const columnId = column.id || `c${colIndex + 1}`;
        return `<label class="checkbox-group">
          <input type="radio" name="matrixCorrect_${draftId}_${rowId}" value="${escapeAttr(columnId)}" ${selectedColumnId === columnId ? 'checked' : ''}>
          ${escapeHTML(column.label || `Column ${colIndex + 1}`)}
        </label>`;
      }).join('')}
    </div>
    <button class="btn btn-ghost btn-sm force-logout-btn" type="button" onclick="removeMatrixRow('${draftId}','${rowId}')">Remove</button>
  </div>`;
}

function scenarioAnswerTemplate(draftId, question={}) {
  const parts = scenarioParts(question.options || {});
  return `<div id="scenarioKeyUI_${draftId}" class="advanced-answer-panel is-hidden">
    <div class="advanced-panel-head">
      <div>
        <div class="options-editor-label">Scenario answer parts</div>
        <p class="advanced-panel-note">Create one large ACCA-style case with multiple response boxes inside it.</p>
      </div>
      <button class="btn btn-outline btn-sm" type="button" onclick="addScenarioPart('${draftId}')">+ Part</button>
    </div>
    <div class="scenario-part-editor" id="scenarioParts_${draftId}">
      ${parts.map((part, index) => scenarioPartTemplate(draftId, part, index)).join('')}
    </div>
  </div>`;
}

function scenarioPartTemplate(draftId, part, index) {
  const partId = part.id || `p${index + 1}`;
  const responseType = String(part.responseType || 'NUMERIC').toUpperCase();
  return `<div class="scenario-part-item" data-part-id="${escapeAttr(partId)}">
    <div class="scenario-part-head">
      <strong>Part ${index + 1}</strong>
      <button class="btn btn-ghost btn-sm force-logout-btn" type="button" onclick="removeScenarioPart('${draftId}','${partId}')">Remove</button>
    </div>
    <div class="input-group">
      <label class="input-label">Prompt *</label>
      <input class="input-field" id="scenarioPrompt_${draftId}_${partId}" value="${escapeAttr(part.prompt || '')}" placeholder="Example: Enter closing inventory value">
    </div>
    <div class="advanced-grid four">
      <div class="input-group">
        <label class="input-label">Response</label>
        <select class="input-field" id="scenarioType_${draftId}_${partId}" onchange="toggleScenarioPartAnswer('${draftId}','${partId}')">
          <option value="NUMERIC" ${responseType === 'NUMERIC' ? 'selected' : ''}>Numeric</option>
          <option value="WRITTEN" ${responseType === 'WRITTEN' ? 'selected' : ''}>Written</option>
        </select>
      </div>
      <div class="input-group">
        <label class="input-label">Marks</label>
        <input class="input-field" id="scenarioPoints_${draftId}_${partId}" type="number" min="1" max="100" value="${Number(part.points || 1)}">
      </div>
      <div class="input-group scenario-answer-field" id="scenarioAnswerWrap_${draftId}_${partId}">
        <label class="input-label">Answer</label>
        <input class="input-field" id="scenarioAnswer_${draftId}_${partId}" type="number" step="any" value="${escapeAttr(part.answer || '')}">
      </div>
      <div class="input-group scenario-answer-field" id="scenarioToleranceWrap_${draftId}_${partId}">
        <label class="input-label">Tolerance</label>
        <input class="input-field" id="scenarioTolerance_${draftId}_${partId}" type="number" min="0" step="any" value="${escapeAttr(part.tolerance || 0)}">
      </div>
    </div>
  </div>`;
}

function questionDraftTemplate(draftId, number, question={}) {
  const type = normalizeQuestionType(question.type);
  const options = question.options || {};
  const correctKeys = question.correctKeys || ['A'];
  const imageData = question.imageData || '';
  const remarkImageData = question.remarkImageData || '';
  const points = Number(question.points || 1);
  const remarkVideoUrl = question.remarkVideoUrl || '';
  const removeButton = questionDraftIds.length > 1
    ? `<button class="btn btn-ghost btn-sm force-logout-btn" onclick="removeQuestionDraft('${draftId}')">Remove</button>`
    : '';
  const optionRows = ['A','B','C','D'].map(key => `
    <div class="option-row">
      <span class="opt-key">${key}</span>
      <input class="input-field" id="opt_${draftId}_${key}" aria-label="Option ${key}" placeholder="Option ${key} text" value="${escapeHTML(options[key] || '')}">
    </div>
  `).join('');
  const multiChecks = ['A','B','C','D'].map(key => `
    <label class="checkbox-group">
      <input type="checkbox" id="ck_${draftId}_${key}" value="${key}" ${correctKeys.includes(key) ? 'checked' : ''}> Option ${key}
    </label>
  `).join('');

  return `<section class="question-draft-card" data-draft-id="${draftId}">
    <div class="question-draft-head">
      <div>
        <div class="question-draft-label">Question ${number}</div>
        <div class="question-draft-subtitle">Create the prompt, choose the response format, and add review guidance.</div>
      </div>
      ${removeButton}
    </div>

    <div class="question-editor-block">
      <div class="question-editor-block-head">
        <span class="question-editor-step">1</span>
        <div>
          <h3>Question prompt</h3>
          <p>Write the stem and add any supporting content students need to see.</p>
        </div>
      </div>
      ${questionComposerTemplate(draftId, imageData, question.text || '')}
      ${questionContentTablesTemplate(draftId, question)}
    </div>

    <div class="question-editor-block">
      <div class="question-editor-block-head">
        <span class="question-editor-step">2</span>
        <div>
          <h3>Answer setup</h3>
          <p>Choose how students will respond and mark the correct answer.</p>
        </div>
      </div>
      <div class="question-draft-meta-row">
        <div class="input-group">
          <label class="input-label" for="qType_${draftId}">Response type</label>
          <select class="input-field" id="qType_${draftId}" onchange="updateCorrectKeyUI('${draftId}')">
            <option value="single" ${type === 'single' ? 'selected' : ''}>Single answer</option>
            <option value="multi" ${type === 'multi' ? 'selected' : ''}>Multiple answers</option>
            <option value="numeric" ${type === 'numeric' ? 'selected' : ''}>Numeric calculation</option>
            <option value="written" ${type === 'written' ? 'selected' : ''}>Written response</option>
            <option value="true_false" ${type === 'true_false' ? 'selected' : ''}>True / False</option>
            <option value="matrix" ${type === 'matrix' ? 'selected' : ''}>Matrix table</option>
            <option value="scenario" ${type === 'scenario' ? 'selected' : ''}>Scenario / multi-part</option>
          </select>
        </div>
        <div class="input-group">
          <label class="input-label" for="qPoints_${draftId}">Marks *</label>
          <input class="input-field" id="qPoints_${draftId}" type="number" min="1" max="100" step="1" value="${points}">
        </div>
      </div>

      <div id="answerOptionsUI_${draftId}" class="answer-options-panel">
        <div class="options-editor-label">Answer options</div>
        <div class="options-editor-grid">${optionRows}</div>
      </div>

      <div id="singleKeyUI_${draftId}" class="answer-key-panel">
        <div class="input-group">
          <label class="input-label" for="correctKeySingle_${draftId}">Correct answer *</label>
          <select class="input-field" id="correctKeySingle_${draftId}">
            ${['A','B','C','D'].map(key => `<option value="${key}" ${correctKeys[0] === key ? 'selected' : ''}>${key}</option>`).join('')}
          </select>
        </div>
      </div>

      <div id="multiKeyUI_${draftId}" class="multi-key-panel is-hidden">
        <div class="options-editor-label">Correct answers</div>
        <div class="multi-key-options">${multiChecks}</div>
      </div>

      <div id="trueFalseKeyUI_${draftId}" class="true-false-key-panel is-hidden">
        <div class="options-editor-label">Correct answer</div>
        <div class="true-false-choice-grid">
          <label class="true-false-choice">
            <input type="radio" name="tf_${draftId}" id="tf_${draftId}_TRUE" value="TRUE" ${!correctKeys.includes('FALSE') ? 'checked' : ''}>
            <span>True</span>
          </label>
          <label class="true-false-choice">
            <input type="radio" name="tf_${draftId}" id="tf_${draftId}_FALSE" value="FALSE" ${correctKeys.includes('FALSE') ? 'checked' : ''}>
            <span>False</span>
          </label>
        </div>
      </div>

      ${numericAnswerTemplate(draftId, question)}
      ${matrixAnswerTemplate(draftId, question)}
      ${scenarioAnswerTemplate(draftId, question)}

      <div id="writtenAnswerUI_${draftId}" class="written-answer-panel is-hidden">
        <strong>Written response</strong>
        <span>Students will type their answer and teachers can review it after submission.</span>
      </div>
    </div>

    <div class="question-editor-block">
      <div class="question-editor-block-head">
        <span class="question-editor-step">3</span>
        <div>
          <h3>Review explanation</h3>
          <p>Add the solution note, photo, or video students should see after submission.</p>
        </div>
      </div>
      <div class="input-group">
        <label class="input-label" for="qRemark_${draftId}">Teacher explanation</label>
        <textarea class="remark-editor-area" id="qRemark_${draftId}" placeholder="Write the solution method, reason, or examiner remark...">${escapeHTML(question.remark || '')}</textarea>
      </div>
      ${questionReviewMediaTemplate(draftId, remarkImageData, remarkVideoUrl)}
    </div>
  </section>`;
}

function questionComposerTemplate(draftId, imageData, text='') {
  return `<div class="question-composer">
    <div class="question-composer-title-row">
      <label class="input-label" for="qText_${draftId}">Question text</label>
      <div class="question-toolbar-actions">
        <button class="btn btn-ghost btn-sm question-toolbar-btn" type="button" onclick="boldQuestionSelection('${draftId}')" aria-label="Bold selected question text" title="Select text, then click to make it bold"><strong>B</strong></button>
        <button class="btn btn-ghost btn-sm question-toolbar-btn" type="button" onclick="addContentTable('${draftId}')">
          <span class="question-toolbar-icon">▦</span>
          Table
        </button>
      </div>
    </div>
    <div class="question-composer-box">
      <textarea class="input-field question-composer-text" id="qText_${draftId}" rows="4" placeholder="Write the question here, or add a question photo. Add a table when needed.">${escapeHTML(text)}</textarea>
      ${questionImageUploadTemplate(draftId, 'imageData', 'Question photo', imageData, { compact:true })}
    </div>
  </div>`;
}

function boldQuestionSelection(draftId) {
  const field = document.getElementById(`qText_${draftId}`);
  if (!field) return;
  const start = field.selectionStart;
  const end = field.selectionEnd;
  const selected = field.value.slice(start, end);
  field.setRangeText(`**${selected}**`, start, end, 'select');
  field.setSelectionRange(start + 2, start + 2 + selected.length);
  field.focus();
}

function questionImageUploadTemplate(draftId, field, label, value='') {
  const options = typeof arguments[4] === 'object' ? arguments[4] : {};
  const inputId = `${field}_${draftId}`;
  const fileId = `${field}File_${draftId}`;
  const hasImage = Boolean(value);
  const compactClass = options.compact ? 'question-image-editor compact-upload' : 'question-image-editor';
  return `<div class="input-group ${compactClass}">
    <label class="input-label">${label}</label>
    <input type="hidden" id="${inputId}" value="${escapeAttr(value)}">
    <input class="is-hidden" type="file" accept="image/png,image/jpeg,image/webp" id="${fileId}" onchange="handleQuestionImageFile('${draftId}','${field}',this.files && this.files[0])">
    <div class="question-dropzone ${hasImage ? 'has-image' : ''}" onclick="document.getElementById('${fileId}').click()" ondragover="event.preventDefault();this.classList.add('drag-over')" ondragleave="this.classList.remove('drag-over')" ondrop="handleQuestionImageDrop(event,'${draftId}','${field}')">
      <div class="question-upload-icon" aria-hidden="true">+</div>
      <div>
        <div class="question-dropzone-copy">${hasImage ? 'Replace photo' : 'Select photo'}</div>
        <div class="question-dropzone-sub">PNG, JPG, WEBP. Use for tables and diagrams.</div>
      </div>
    </div>
    <div class="question-image-preview" id="${field}Preview_${draftId}" style="${hasImage ? '' : 'display:none'}">
      ${hasImage ? `<img src="${escapeAttr(value)}" alt="${escapeHTML(label)}">` : ''}
      <button class="btn btn-ghost btn-sm force-logout-btn" type="button" onclick="clearQuestionImage('${draftId}','${field}')">Remove image</button>
    </div>
  </div>`;
}

function questionReviewMediaTemplate(draftId, imageValue='', videoValue='') {
  const fileId = `remarkMediaFile_${draftId}`;
  const hasMedia = Boolean(imageValue || videoValue);
  return `<div class="input-group question-review-media-editor">
    <label class="input-label">Review attachment</label>
    <input type="hidden" id="remarkImageData_${draftId}" value="${escapeAttr(imageValue)}">
    <input type="hidden" id="remarkVideoData_${draftId}" value="${escapeAttr(videoValue)}">
    <input class="is-hidden" type="file" accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/ogg" id="${fileId}" onchange="handleQuestionReviewMediaFile('${draftId}',this.files && this.files[0])">
    <div class="question-dropzone review-media-dropzone ${hasMedia ? 'has-image' : ''}" onclick="document.getElementById('${fileId}').click()" ondragover="event.preventDefault();this.classList.add('drag-over')" ondragleave="this.classList.remove('drag-over')" ondrop="handleQuestionReviewMediaDrop(event,'${draftId}')">
      <div class="question-upload-icon" aria-hidden="true">+</div>
      <div>
        <div class="question-dropzone-copy">${hasMedia ? 'Replace attachment' : 'Select photo or video'}</div>
        <div class="question-dropzone-sub">Add one explanation photo or video for the review screen.</div>
      </div>
    </div>
    <div class="question-media-preview" id="remarkMediaPreview_${draftId}" style="${hasMedia ? '' : 'display:none'}">
      ${imageValue ? `<img src="${escapeAttr(imageValue)}" alt="Review attachment">` : ''}
      ${videoValue ? `<video controls src="${escapeAttr(videoValue)}"></video>` : ''}
      ${hasMedia ? `<button class="btn btn-ghost btn-sm force-logout-btn" type="button" onclick="clearQuestionReviewMedia('${draftId}')">Remove attachment</button>` : ''}
    </div>
  </div>`;
}

function escapeAttr(value) {
  return String(value || '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}

function handleQuestionImageDrop(event, draftId, field) {
  event.preventDefault();
  event.currentTarget.classList.remove('drag-over');
  const file = event.dataTransfer?.files?.[0];
  handleQuestionImageFile(draftId, field, file);
}

function handleQuestionImageFile(draftId, field, file) {
  if (!file) return;
  if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) {
    showToast('Please upload PNG, JPG, JPEG, or WEBP image.', 'error');
    return;
  }
  if (file.size > 1_500_000) {
    showToast('Image is too large. Please keep it under 1.5 MB.', 'error');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => setQuestionImage(draftId, field, String(reader.result || ''));
  reader.onerror = () => showToast('Could not read image file.', 'error');
  reader.readAsDataURL(file);
}

function setQuestionImage(draftId, field, dataUrl) {
  const input = document.getElementById(`${field}_${draftId}`);
  const preview = document.getElementById(`${field}Preview_${draftId}`);
  if (input) input.value = dataUrl;
  if (preview) {
    preview.style.display = dataUrl ? 'flex' : 'none';
    preview.innerHTML = dataUrl
      ? `<img src="${escapeAttr(dataUrl)}" alt="Question attachment"><button class="btn btn-ghost btn-sm force-logout-btn" type="button" onclick="clearQuestionImage('${draftId}','${field}')">Remove image</button>`
      : '';
  }
}

function clearQuestionImage(draftId, field) {
  setQuestionImage(draftId, field, '');
}

function handleQuestionReviewMediaDrop(event, draftId) {
  event.preventDefault();
  event.currentTarget.classList.remove('drag-over');
  const file = event.dataTransfer?.files?.[0];
  handleQuestionReviewMediaFile(draftId, file);
}

function handleQuestionReviewMediaFile(draftId, file) {
  if (!file) return;
  if (/^image\/(png|jpe?g|webp)$/i.test(file.type)) {
    handleQuestionReviewImageFile(draftId, file);
    return;
  }
  if (/^video\/(mp4|webm|ogg)$/i.test(file.type)) {
    handleQuestionReviewVideoFile(draftId, file);
    return;
  }
  showToast('Please select a PNG, JPG, WEBP, MP4, WEBM, or OGG file.', 'error');
}

function handleQuestionReviewImageFile(draftId, file) {
  if (file.size > 1_500_000) {
    showToast('Photo is too large. Please keep it under 1.5 MB.', 'error');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => setQuestionReviewMedia(draftId, { imageData: String(reader.result || ''), videoData: '' });
  reader.onerror = () => showToast('Could not read photo file.', 'error');
  reader.readAsDataURL(file);
}

function handleQuestionReviewVideoFile(draftId, file) {
  if (file.size > 20_000_000) {
    showToast('Video is too large for local storage. Keep it under 20 MB for now.', 'error');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => setQuestionReviewMedia(draftId, { imageData: '', videoData: String(reader.result || '') });
  reader.onerror = () => showToast('Could not read video file.', 'error');
  reader.readAsDataURL(file);
}

function setQuestionReviewMedia(draftId, { imageData='', videoData='' }={}) {
  const imageInput = document.getElementById(`remarkImageData_${draftId}`);
  const videoInput = document.getElementById(`remarkVideoData_${draftId}`);
  const preview = document.getElementById(`remarkMediaPreview_${draftId}`);
  if (imageInput) imageInput.value = imageData;
  if (videoInput) videoInput.value = videoData;
  if (preview) {
    const hasMedia = Boolean(imageData || videoData);
    preview.style.display = hasMedia ? 'flex' : 'none';
    preview.innerHTML = hasMedia
      ? `${imageData ? `<img src="${escapeAttr(imageData)}" alt="Review attachment">` : ''}${videoData ? `<video controls src="${escapeAttr(videoData)}"></video>` : ''}<button class="btn btn-ghost btn-sm force-logout-btn" type="button" onclick="clearQuestionReviewMedia('${draftId}')">Remove attachment</button>`
      : '';
  }
}

function clearQuestionReviewMedia(draftId) {
  setQuestionReviewMedia(draftId);
}

function bindQuestionDraftEnterFlow(draftId) {
  bindEnterAdvance(`qType_${draftId}`, `qPoints_${draftId}`);
  bindEnterAdvance(`qPoints_${draftId}`, `qText_${draftId}`);
  bindEnterAdvance(`opt_${draftId}_A`, `opt_${draftId}_B`);
  bindEnterAdvance(`opt_${draftId}_B`, `opt_${draftId}_C`);
  bindEnterAdvance(`opt_${draftId}_C`, `opt_${draftId}_D`);
  bindEnterAdvance(`opt_${draftId}_D`, () => {
    const typeEl = document.getElementById(`qType_${draftId}`);
    if (typeEl?.value === 'multi') focusField(`ck_${draftId}_A`);
    else if (typeEl?.value === 'true_false') focusField(`tf_${draftId}_TRUE`);
    else focusField(typeEl?.value === 'written' ? `qRemark_${draftId}` : `correctKeySingle_${draftId}`);
  });
  bindEnterAdvance(`correctKeySingle_${draftId}`, `qRemark_${draftId}`);
  ['A','B','C'].forEach((key, index) => bindEnterAdvance(`ck_${draftId}_${key}`, `ck_${draftId}_${['B','C','D'][index]}`));
  bindEnterAdvance(`ck_${draftId}_D`, `qRemark_${draftId}`);
}

function renderQuestionDrafts(questions=[]) {
  const list = document.getElementById('questionDraftList');
  if (!list) return;
  list.innerHTML = questionDraftIds.map((draftId, index) => questionDraftTemplate(draftId, index + 1, questions[index] || {})).join('');
  questionDraftIds.forEach(draftId => {
    updateCorrectKeyUI(draftId);
    bindQuestionDraftEnterFlow(draftId);
  });
  list.oninput = event => {
    if (event.target.id.startsWith('qPoints_') || event.target.id.startsWith('scenarioPoints_')) updateQuestionMarksSummary();
  };
  const saveBtn = document.getElementById('saveQuestionBtn');
  const editId = document.getElementById('editQuestionId')?.value;
  if (saveBtn) saveBtn.textContent = editId || questionDraftIds.length === 1 ? 'Save Question' : 'Save Questions';
  updateQuestionMarksSummary();
}

function updateQuestionMarksSummary() {
  const examId = document.getElementById('qExamAssign')?.value;
  const exam = getExams().find(item => item.id === examId);
  const total = Number(exam?.totalMarks || 100);
  const editId = document.getElementById('editQuestionId')?.value;
  const existing = (exam?.questions || []).reduce((sum, question) => sum + Number(question.points || 1), 0);
  const editedPoints = editId ? Number(exam?.questions?.find(question => question.id === editId)?.points || 0) : 0;
  const drafts = questionDraftIds.reduce((sum, draftId) => {
    const type = document.getElementById(`qType_${draftId}`)?.value;
    const points = type === 'scenario'
      ? Array.from(document.querySelectorAll(`#scenarioParts_${draftId} .scenario-part-item`)).reduce((partSum, part) => partSum + Number(document.getElementById(`scenarioPoints_${draftId}_${part.dataset.partId}`)?.value || 0), 0)
      : Number(document.getElementById(`qPoints_${draftId}`)?.value || 0);
    return sum + points;
  }, 0);
  const assigned = existing - editedPoints + drafts;
  const remaining = total - assigned;
  const summary = document.getElementById('questionMarksSummary');
  const progress = summary?.querySelector('.question-marks-progress');
  if (!summary) return;
  document.getElementById('questionMarksAssigned').textContent = `${assigned} / ${total}`;
  document.getElementById('questionMarksRemaining').textContent = String(remaining);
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
  if (!typeEl || !singleEl || !multiEl || !writtenEl || !trueFalseEl || !optionsEl || !numericEl || !matrixEl || !scenarioEl) return;
  singleEl.style.display = typeEl.value === 'single' ? 'block' : 'none';
  multiEl.style.display = typeEl.value === 'multi' ? 'block' : 'none';
  trueFalseEl.style.display = typeEl.value === 'true_false' ? 'block' : 'none';
  numericEl.style.display = typeEl.value === 'numeric' ? 'block' : 'none';
  matrixEl.style.display = typeEl.value === 'matrix' ? 'block' : 'none';
  scenarioEl.style.display = typeEl.value === 'scenario' ? 'block' : 'none';
  writtenEl.style.display = typeEl.value === 'written' ? 'flex' : 'none';
  optionsEl.style.display = (typeEl.value === 'single' || typeEl.value === 'multi') ? 'block' : 'none';
  document.querySelectorAll(`#scenarioParts_${draftId} .scenario-part-item`).forEach(item => {
    toggleScenarioPartAnswer(draftId, item.dataset.partId);
  });
  updateQuestionMarksSummary();
}

function addMatrixRow(draftId) {
  const rowsEl = document.getElementById(`matrixRows_${draftId}`);
  if (!rowsEl) return;
  const rowId = `r${rowsEl.children.length + 1}_${Math.floor(Math.random() * 10000)}`;
  const columns = [
    { id: 'c1', label: document.getElementById(`matrixCol_${draftId}_c1`)?.value || 'True' },
    { id: 'c2', label: document.getElementById(`matrixCol_${draftId}_c2`)?.value || 'False' }
  ];
  rowsEl.insertAdjacentHTML('beforeend', matrixRowTemplate(draftId, { id: rowId, text: '' }, rowsEl.children.length, columns, ''));
}

function removeMatrixRow(draftId, rowId) {
  const rowsEl = document.getElementById(`matrixRows_${draftId}`);
  const rowEl = Array.from(rowsEl?.children || []).find(child => child.dataset.rowId === rowId);
  if (rowEl && rowsEl.children.length > 1) rowEl.remove();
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
    const rows = Array.from(card.querySelectorAll('tbody tr')).map(row => {
      const cells = Array.from(row.querySelectorAll('.content-table-cell')).map(input => input.value.trim());
      while (cells.length < columns.length) cells.push('');
      return cells.slice(0, columns.length);
    });
    return {
      id: card.dataset.tableId || `table${tableIndex + 1}_${Math.floor(Math.random() * 10000)}`,
      caption: card.querySelector('.content-table-caption')?.value.trim() || '',
      columns,
      rows
    };
  }).filter(table => {
    if (opts.allowEmpty) return true;
    const hasCaption = Boolean(table.caption);
    const hasCell = table.rows.some(row => row.some(Boolean));
    return hasCaption || hasCell;
  });
}

function renderContentTablesForDraft(draftId, tables) {
  const list = document.getElementById(`contentTables_${draftId}`);
  if (!list) return;
  list.innerHTML = tables.length
    ? tables.map((table, index) => contentTableEditorTemplate(draftId, table, index)).join('')
    : contentTableEmptyTemplate(draftId);
}

function addContentTable(draftId) {
  const tables = collectContentTablesFromDraft(draftId, { allowEmpty:true });
  tables.push({
    id: `table${tables.length + 1}_${Math.floor(Math.random() * 10000)}`,
    caption: '',
    columns: ['Particulars', 'Amount'],
    rows: [['', '']]
  });
  renderContentTablesForDraft(draftId, tables);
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
  table.columns.push(`Column ${table.columns.length + 1}`);
  table.rows = table.rows.map(row => [...row, '']);
  renderContentTablesForDraft(draftId, tables);
}

function removeContentTableColumn(draftId, tableIndex, columnIndex) {
  const tables = collectContentTablesFromDraft(draftId, { allowEmpty:true });
  const table = tables[tableIndex];
  if (!table || table.columns.length <= 1) return;
  table.columns.splice(columnIndex, 1);
  table.rows = table.rows.map(row => row.filter((_, index) => index !== columnIndex));
  renderContentTablesForDraft(draftId, tables);
}

function addContentTableRow(draftId, tableIndex) {
  const tables = collectContentTablesFromDraft(draftId, { allowEmpty:true });
  const table = tables[tableIndex];
  if (!table) return;
  table.rows.push(table.columns.map(() => ''));
  renderContentTablesForDraft(draftId, tables);
}

function removeContentTableRow(draftId, tableIndex, rowIndex) {
  const tables = collectContentTablesFromDraft(draftId, { allowEmpty:true });
  const table = tables[tableIndex];
  if (!table || table.rows.length <= 1) return;
  table.rows.splice(rowIndex, 1);
  renderContentTablesForDraft(draftId, tables);
}

function getDraftQuestionData(draftId, index, opts={}) {
  const text = document.getElementById(`qText_${draftId}`)?.value.trim() || '';
  const remark = document.getElementById(`qRemark_${draftId}`)?.value.trim() || '';
  const imageData = document.getElementById(`imageData_${draftId}`)?.value || '';
  const remarkImageData = document.getElementById(`remarkImageData_${draftId}`)?.value || '';
  const remarkVideoUrl = document.getElementById(`remarkVideoData_${draftId}`)?.value || '';
  const points = Number(document.getElementById(`qPoints_${draftId}`)?.value || 1);
  const type = normalizeQuestionType(document.getElementById(`qType_${draftId}`)?.value || 'single');
  const contentTables = collectContentTablesFromDraft(draftId);
  const options = {};
  ['A','B','C','D'].forEach(key => {
    options[key] = document.getElementById(`opt_${draftId}_${key}`)?.value.trim() || '';
  });

  const buildNumeric = () => {
    const answer = document.getElementById(`numericAnswer_${draftId}`)?.value.trim() || '';
    const tolerance = Number(document.getElementById(`numericTolerance_${draftId}`)?.value || 0);
    return { options: { answer, tolerance }, correctKeys: answer ? [answer] : [] };
  };

  const buildMatrix = () => {
    const columns = [
      { id: 'c1', label: document.getElementById(`matrixCol_${draftId}_c1`)?.value.trim() || 'True' },
      { id: 'c2', label: document.getElementById(`matrixCol_${draftId}_c2`)?.value.trim() || 'False' }
    ];
    const rows = Array.from(document.querySelectorAll(`#matrixRows_${draftId} .matrix-row-item`)).map((rowEl, rowIndex) => {
      const rowId = rowEl.dataset.rowId || `r${rowIndex + 1}`;
      return {
        id: rowId,
        text: document.getElementById(`matrixRowText_${draftId}_${rowId}`)?.value.trim() || ''
      };
    });
    const correctKeys = rows.map(row => {
      const selected = document.querySelector(`input[name="matrixCorrect_${draftId}_${row.id}"]:checked`)?.value || '';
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
    const correctKeys = type === 'single'
      ? [document.getElementById(`correctKeySingle_${draftId}`)?.value || 'A']
      : ['A','B','C','D'].filter(key => document.getElementById(`ck_${draftId}_${key}`)?.checked);
    return { text, type, options: attachContentTables(options, contentTables), correctKeys, remark, imageData, remarkImageData, remarkVideoUrl, points };
  }

  const label = `Question ${index + 1}`;
  if (text.length < 3 && !imageData) throw new Error(`${label}: enter question text or add a question photo.`);
  if (!Number.isInteger(points) || points < 1 || points > 100) throw new Error(`${label}: marks must be a whole number from 1 to 100.`);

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

  const missingOptions = ['A','B','C','D'].filter(key => !options[key]);
  if (missingOptions.length) throw new Error(`${label}: please fill option ${missingOptions.join(', ')}.`);

  let correctKeys = [];
  if (type === 'single') {
    correctKeys = [document.getElementById(`correctKeySingle_${draftId}`).value];
  } else {
    correctKeys = ['A','B','C','D'].filter(key => document.getElementById(`ck_${draftId}_${key}`).checked);
    if (correctKeys.length < 2) throw new Error(`${label}: select at least 2 correct answers for a multi-answer question.`);
  }

  return { text, type, options: attachContentTables(options, contentTables), correctKeys, remark, imageData, remarkImageData, remarkVideoUrl, points };
}

function collectQuestionDraftValues(opts={}) {
  return questionDraftIds.map((draftId, index) => getDraftQuestionData(draftId, index, opts));
}

function openQuestionModal(preselectedExamId) {
  const examId = preselectedExamId || qFilter;
  const exam = getExams().find(e=>e.id===examId);
  if (!exam) { showToast('Open an exam folder before adding a question.','error'); return; }
  questionDraftIds = [`draft${++questionDraftCounter}`];
  document.getElementById('qModalTitle').textContent = 'Add Questions';
  document.getElementById('editQuestionId').value = '';
  populateExamDropdowns();
  document.getElementById('qExamAssign').value = examId;
  document.getElementById('qExamContext').innerHTML = `<strong>${exam.title}</strong><span>${exam.subject} · ${exam.status}</span>`;
  document.getElementById('addQuestionDraftBtn').style.display = 'inline-flex';
  document.getElementById('saveQuestionBtn').textContent = 'Save Question';
  renderQuestionDrafts();
  document.getElementById('questionModal').style.display = 'flex';
  setTimeout(()=>focusField(questionDraftIds[0] ? `qText_${questionDraftIds[0]}` : ''), 50);
}

function openEditQuestion(examId, qId) {
  const exam = getExams().find(e=>e.id===examId);
  if (!exam) return;
  const q = exam.questions.find(q=>q.id===qId);
  if (!q) return;

  questionDraftIds = [`draft${++questionDraftCounter}`];
  document.getElementById('qModalTitle').textContent = 'Edit Question';
  document.getElementById('editQuestionId').value = qId;

  populateExamDropdowns();
  document.getElementById('qExamAssign').value = examId;
  document.getElementById('qExamContext').innerHTML = `<strong>${exam.title}</strong><span>${exam.subject} · ${exam.status}</span>`;
  document.getElementById('addQuestionDraftBtn').style.display = 'none';
  document.getElementById('saveQuestionBtn').textContent = 'Save Question';
  renderQuestionDrafts([q]);
  document.getElementById('questionModal').style.display = 'flex';
  setTimeout(()=>focusField(`qText_${questionDraftIds[0]}`), 50);
}

async function saveQuestion() {
  if (questionSaveInFlight) return;
  const examId = document.getElementById('qExamAssign').value;
  const editId = document.getElementById('editQuestionId').value;
  const saveBtn = document.getElementById('saveQuestionBtn');

  if (!examId) { showToast('Please select an exam.','error'); return; }

  let draftQuestions = [];
  try {
    draftQuestions = collectQuestionDraftValues();
  } catch(e) {
    showToast(e.message || 'Please complete every question.', 'error');
    return;
  }

  const exam = getExams().find(e=>e.id===examId);
  if (!exam) { showToast('Exam not found.','error'); return; }
  if (!draftQuestions.length) { showToast('Add at least one question.','error'); return; }

  try {
    questionSaveInFlight = true;
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.dataset.originalText = saveBtn.textContent;
      saveBtn.textContent = editId ? 'Saving...' : 'Saving questions...';
    }
    const baseOrder = (exam.questions || []).length;
    let savedCount = 0;
    for (const [index, question] of draftQuestions.entries()) {
      const result = await window.BrightAPI.saveQuestion({
        examId,
        questionId: editId || undefined,
        question: {
          ...question,
          sortOrder: editId ? undefined : baseOrder + index
        }
      });
      const savedQuestion = upsertQuestionLocal(examId, result.question);
      addAuditEntry(editId ? 'QUESTION_UPDATED' : 'QUESTION_CREATED', savedQuestion.id);
      savedCount++;
    }
    await syncExamsFromApiIfReady();
    closeModal('questionModal');
    qFilter = examId;
    refreshAll();
    showToast(editId
      ? 'Question updated.'
      : `${savedCount} question${savedCount!==1?'s':''} added to "${exam.title}".`, 'success');
  } catch(e) {
    showToast(e.message || 'Could not save question.', 'error');
  } finally {
    questionSaveInFlight = false;
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = saveBtn.dataset.originalText || 'Save Question';
      delete saveBtn.dataset.originalText;
    }
  }
}

async function deleteQuestion(examId, qId) {
  return runAdminActionOnce(`question:delete:${qId}`, async () => {
    const data = getData();
    const exam = data.exams.find(e=>e.id===examId);
    if (!exam) return;
    const question = exam.questions.find(q=>q.id===qId);
    if (!question) return;
    const warning = [
      'Delete this question?',
      '',
      question.text,
      exam.status === 'published' ? 'This exam is published, so the question will be removed from the live paper.' : '',
      'This cannot be undone.'
    ].filter(Boolean).join('\n');
    if (!confirm(warning)) return;
    try {
      await window.BrightAPI.deleteQuestion(qId, examId);
      exam.questions = exam.questions.filter(q=>q.id!==qId);
      saveSharedData(data);
      addAuditEntry('QUESTION_DELETED', qId);
      showToast('Question deleted.','success');
      refreshAll();
    } catch(e) {
      showToast(e.message || 'Could not delete question.', 'error');
    }
  }, { busyText: 'Deleting...' });
}

window.handleContentTableEnter = handleContentTableEnter;
