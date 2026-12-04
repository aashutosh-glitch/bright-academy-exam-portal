function contentTableEditorTemplate(draftId, table, tableIndex) {
  const columns = table.columns.length ? table.columns : ['Particulars', 'Amount'];
  const rows = table.rows.length ? table.rows : [['', '']];
  const answerCells = table.answerCells || [];
  const rowStyles = table.rowStyles || [];
  const cellStyles = table.cellStyles || [];
  const answerCell = (rowIndex, columnIndex) => answerCells.find(cell => cell.row === rowIndex && cell.column === columnIndex) || {};
  const cellStyle = (rowIndex, columnIndex) => cellStyles.find(cell => cell.row === rowIndex && cell.column === columnIndex) || {};
  return `<div class="content-table-card" data-table-index="${tableIndex}" data-table-id="${escapeAttr(table.id || `table${tableIndex + 1}`)}">
    <div class="content-table-head">
      <div class="content-table-title-group">
        <div class="content-table-title">Table ${tableIndex + 1}</div>
        <input class="input-field content-table-caption" value="${escapeAttr(table.caption || '')}" placeholder="Optional table title" onkeydown="handleContentTableEnter(event)">
      </div>
      <div class="content-table-actions">
        <button class="btn btn-ghost btn-sm force-logout-btn" type="button" onclick="removeContentTable('${draftId}',${tableIndex})">Remove</button>
      </div>
    </div>
    <div class="content-table-tools" role="toolbar" aria-label="Spreadsheet editing tools" data-table-tools="${tableIndex}">
      <span class="content-table-active-cell" data-active-cell-label>Select a cell to edit it.</span>
      <div class="content-table-tool-actions">
        <div class="content-table-tool-group" role="group" aria-label="Table structure"><button class="btn btn-ghost btn-sm" type="button" onclick="addContentTableRow('${draftId}',${tableIndex})">+ Row</button><button class="btn btn-ghost btn-sm" type="button" onclick="addContentTableColumn('${draftId}',${tableIndex})">+ Column</button></div>
        <div class="content-table-tool-group" role="group" aria-label="Cell formatting"><button class="btn btn-ghost btn-sm" type="button" data-cell-format="bold" aria-pressed="false" disabled onclick="toggleContentTableCellFormat(this,'${draftId}',${tableIndex},'bold')">Bold</button><button class="btn btn-ghost btn-sm" type="button" data-cell-format="indent" aria-pressed="false" disabled onclick="toggleContentTableCellFormat(this,'${draftId}',${tableIndex},'indent')">Indent</button></div>
        <button class="btn btn-ghost btn-sm" type="button" data-preview-trigger aria-expanded="false" onclick="openContentTablePreview('${draftId}',${tableIndex})">Preview</button>
      </div>
    </div>
    <div class="content-table-scroll" role="region" aria-label="Scrollable table editor" tabindex="0">
      <table class="content-table-editor">
        <thead>
          <tr><th class="content-table-corner" aria-hidden="true"></th>${columns.map((column, columnIndex) => `<th scope="col">
            <div class="content-table-heading-cell">
              <span class="content-table-column-letter">${contentTableColumnLabel(columnIndex)}</span>
              <input class="input-field content-table-column" data-column-index="${columnIndex}" value="${escapeAttr(column)}" placeholder="Column ${columnIndex + 1}" onkeydown="handleContentTableEnter(event)">
              ${columns.length > 1 ? `<button class="content-table-remove-cell" type="button" onclick="removeContentTableColumn('${draftId}',${tableIndex},${columnIndex})" title="Remove column" aria-label="Remove column ${columnIndex + 1}">×</button>` : ''}
            </div>
          </th>`).join('')}</tr>
        </thead>
        <tbody>
          ${rows.map((row, rowIndex) => `<tr class="table-row-${escapeAttr(rowStyles[rowIndex] || 'normal')}" data-row-index="${rowIndex}" data-row-style="${escapeAttr(rowStyles[rowIndex] || 'normal')}">
            <th scope="row" class="content-table-row-number">
              <div class="content-table-row-meta"><span>${rowIndex + 1}</span>${rows.length > 1 ? `<button class="content-table-remove-cell" type="button" onclick="removeContentTableRow('${draftId}',${tableIndex},${rowIndex})" title="Remove row" aria-label="Remove row ${rowIndex + 1}">×</button>` : ''}</div>
              <label class="content-table-row-style-label">Row style<select class="input-field content-table-row-style" aria-label="Style for row ${rowIndex + 1}" onchange="setContentTableRowStyle(this,'${draftId}',${tableIndex},${rowIndex})"><option value="normal" ${!rowStyles[rowIndex] || rowStyles[rowIndex] === 'normal' ? 'selected' : ''}>Normal</option><option value="section" ${rowStyles[rowIndex] === 'section' ? 'selected' : ''}>Section heading</option><option value="total" ${rowStyles[rowIndex] === 'total' ? 'selected' : ''}>Bold total</option><option value="indent" ${rowStyles[rowIndex] === 'indent' ? 'selected' : ''}>Indented</option><option value="rule" ${rowStyles[rowIndex] === 'rule' ? 'selected' : ''}>Top rule</option></select></label>
            </th>
            ${columns.map((_, columnIndex) => {
              const answer = answerCell(rowIndex, columnIndex);
              const style = cellStyle(rowIndex, columnIndex);
              const styleClasses = [style.bold ? 'is-bold' : '', style.indent ? 'is-indented' : ''].filter(Boolean).join(' ');
              return `<td class="content-table-editor-cell ${styleClasses}" data-row-index="${rowIndex}" data-column-index="${columnIndex}" data-answer-type="${escapeAttr(answer.type || '')}" data-answer="${escapeAttr(answer.answer ?? '')}" data-choices="${escapeAttr(JSON.stringify(answer.choices || []))}" data-tolerance="${escapeAttr(answer.tolerance || 0)}" data-weight="${escapeAttr(answer.weight || 1)}" data-bold="${style.bold ? 'true' : 'false'}" data-indent="${style.indent ? 'true' : 'false'}" onclick="if(!event.target.closest('.content-table-cell, .content-table-answer-editor')) clearContentTableCellSelection(this,'${draftId}',${tableIndex})">
                <input class="input-field content-table-cell" data-column-index="${columnIndex}" value="${escapeAttr(row[columnIndex] || '')}" placeholder="Type here" aria-label="Row ${rowIndex + 1}, column ${columnIndex + 1}" onfocus="selectContentTableCell(this,'${draftId}',${tableIndex})" onkeydown="handleContentTableEnter(event)">
                <div class="content-table-answer-editor is-hidden" data-cell-answer-editor>
                  <label data-cell-type-control>Answer type<select class="input-field" data-editor-answer-type onchange="setContentTableAnswerType(this,'${draftId}',${tableIndex})"><option value="text">None (text only)</option><option value="select">Dropdown answer</option><option value="number">Number answer</option></select></label>
                  <small class="content-table-answer-type-note is-hidden" data-answer-type-note>Section heading rows do not have student answer fields. Change the row style to Normal to add one.</small>
                  <div class="content-table-answer-fields is-hidden" data-answer-fields>
                    <label>Correct answer<span data-editor-answer-control></span></label>
                    <div class="content-table-answer-choices-field is-hidden"><span>Dropdown choices, one per box</span><div class="content-table-choice-list" data-editor-choice-list></div><button class="btn btn-ghost btn-sm" type="button" onclick="addContentTableChoice('${draftId}',${tableIndex})">+ Add choice</button></div>
                    <label class="content-table-answer-tolerance-field is-hidden">Accepted tolerance<input class="input-field" data-editor-answer-tolerance type="number" min="0" step="any" value="0" oninput="syncContentTableAnswer('${draftId}',${tableIndex})"></label>
                    <label>Marks<input class="input-field" data-editor-answer-weight type="number" min="0.01" step="0.01" value="1" oninput="syncContentTableAnswer('${draftId}',${tableIndex})"></label>
                  </div>
                </div>
                <div data-cell-answer-preview>${answer.type ? contentTableAnswerPreviewHTML(answer) : ''}</div>
              </td>`;
            }).join('')}
          </tr>`).join('')}
        </tbody>
      </table>
    </div>
    <dialog class="content-table-preview" aria-label="Table preview" onclose="this.closest('.content-table-card').querySelector('[data-preview-trigger]').setAttribute('aria-expanded','false')">
      <div class="content-table-preview-head"><h2>Table preview</h2><button class="btn btn-ghost btn-sm" type="button" onclick="this.closest('dialog').close()">Close</button></div>
      <div class="content-table-preview-body" data-content-table-preview-body></div>
    </dialog>
  </div>`;
}

function openContentTablePreview(draftId, tableIndex) {
  const card = contentTableCard(draftId, tableIndex);
  const dialog = card?.querySelector('.content-table-preview');
  const preview = dialog?.querySelector('[data-content-table-preview-body]');
  const table = card?.querySelector('.content-table-editor')?.cloneNode(true);
  if (!dialog || !preview || !table) return;
  table.className = '';
  const tablePreview = document.createElement('div');
  tablePreview.className = 'question-content-table';
  const caption = card.querySelector('.content-table-caption')?.value.trim();
  if (caption) {
    const title = document.createElement('div');
    title.className = 'question-content-table-caption';
    title.textContent = caption;
    tablePreview.append(title);
  }
  table.querySelector('thead .content-table-corner')?.remove();
  table.querySelectorAll('thead th').forEach(heading => {
    heading.textContent = heading.querySelector('input')?.value || '';
  });
  table.querySelectorAll('.content-table-row-number').forEach(number => number.remove());
  table.querySelectorAll('tbody tr').forEach(row => { row.className = `table-row-${row.dataset.rowStyle || 'normal'}`; });
  table.querySelectorAll('tbody td').forEach(cell => {
    const textInput = cell.querySelector('.content-table-cell');
    const prompt = textInput?.value || '';
    cell.classList.remove('content-table-editor-cell', 'is-selected', 'is-bold', 'is-indented');
    cell.classList.toggle('table-cell-bold', cell.dataset.bold === 'true');
    cell.classList.toggle('table-cell-indent', cell.dataset.indent === 'true');
    if (cell.dataset.answerType) {
      cell.textContent = '';
      const content = document.createElement('div');
      content.className = 'table-answer-cell-content';
      if (prompt) {
        const promptText = document.createElement('span');
        promptText.className = 'table-answer-prompt';
        promptText.textContent = prompt;
        content.append(promptText);
      }
      cell.append(content);
    } else if (textInput) {
      cell.textContent = prompt;
    }
    if (cell.dataset.answerType === 'select') {
      const select = document.createElement('select');
      select.className = 'table-answer-select';
      select.setAttribute('aria-label', 'Dropdown answer preview');
      select.add(new Option('Choose…', ''));
      JSON.parse(cell.dataset.choices || '[]').forEach(choice => select.add(new Option(choice, choice)));
      cell.querySelector('.table-answer-cell-content').append(select);
    } else if (cell.dataset.answerType === 'number') {
      const answer = document.createElement('input');
      answer.type = 'number';
      answer.className = 'table-answer-number';
      answer.setAttribute('aria-label', 'Number answer preview');
      cell.querySelector('.table-answer-cell-content').append(answer);
    }
  });
  const scroll = document.createElement('div');
  scroll.className = 'question-content-table-scroll';
  scroll.append(table);
  tablePreview.append(scroll);
  preview.replaceChildren(tablePreview);
  dialog.closest('.content-table-card').querySelector('[data-preview-trigger]').setAttribute('aria-expanded', 'true');
  dialog.showModal();
}

function contentTableColumnLabel(index) {
  let label = '';
  for (let value = index + 1; value; value = Math.floor((value - 1) / 26)) label = String.fromCharCode(65 + (value - 1) % 26) + label;
  return label;
}

function contentTableAnswerPreviewHTML(answer) {
  const correctAnswer = String(answer.answer ?? '');
  if (answer.type === 'select') {
    const choices = answer.choices || [];
    return `<div class="content-table-answer-slot"><select disabled aria-label="Correct dropdown answer"><option value="" ${correctAnswer ? '' : 'selected'}>Choose…</option>${choices.map(choice => `<option value="${escapeAttr(choice)}"${choice === correctAnswer ? ' selected' : ''}>${escapeHTML(choice)}</option>`).join('')}</select><div class="content-table-answer-choices-preview"><strong>Available choices</strong><ul>${choices.length ? choices.map(choice => `<li${choice === correctAnswer ? ' class="is-correct-answer"' : ''}>${escapeHTML(choice)}</li>`).join('') : '<li class="is-empty">No choices added</li>'}</ul></div><span>Dropdown answer</span></div>`;
  }
  if (answer.type === 'number') {
    const tolerance = Number(answer.tolerance || 0);
    return `<div class="content-table-answer-slot"><input type="number" disabled aria-label="Correct number answer" value="${escapeAttr(correctAnswer)}"><span>Correct answer${tolerance ? ` · accepted tolerance ±${escapeHTML(String(tolerance))}` : ''}</span></div>`;
  }
  return '';
}

function contentTableCard(draftId, tableIndex) {
  return document.querySelector(`#contentTables_${draftId} .content-table-card[data-table-index="${tableIndex}"]`);
}

function selectedContentTableCell(draftId, tableIndex) {
  const card = contentTableCard(draftId, tableIndex);
  return card?.querySelector(`.content-table-editor-cell[data-row-index="${card.dataset.activeRow}"][data-column-index="${card.dataset.activeColumn}"]`);
}

function selectContentTableCell(input, draftId, tableIndex) {
  const card = contentTableCard(draftId, tableIndex);
  const cell = input.closest('.content-table-editor-cell');
  if (!card || !cell) return;
  card.dataset.activeRow = cell.dataset.rowIndex;
  card.dataset.activeColumn = cell.dataset.columnIndex;
  card.querySelectorAll('.content-table-editor-cell.is-selected').forEach(item => item.classList.remove('is-selected'));
  cell.classList.add('is-selected');
  const rowIndex = Number(cell.dataset.rowIndex);
  const columnIndex = Number(cell.dataset.columnIndex);
  card.querySelector('[data-active-cell-label]').textContent = `${contentTableColumnLabel(columnIndex)}${rowIndex + 1} selected`;
  card.querySelectorAll('[data-cell-answer-editor]').forEach(editor => editor.classList.add('is-hidden'));
  cell.querySelector('[data-cell-answer-editor]').classList.remove('is-hidden');
  card.querySelectorAll('[data-cell-format]').forEach(button => {
    const style = button.dataset.cellFormat;
    button.disabled = false;
    button.setAttribute('aria-pressed', String(cell.dataset[style] === 'true'));
  });
  fillContentTableToolbar(card, cell);
}

function clearContentTableCellSelection(cell, draftId, tableIndex) {
  const card = contentTableCard(draftId, tableIndex);
  if (!card) return;
  card.querySelectorAll('.content-table-editor-cell.is-selected').forEach(selected => selected.classList.remove('is-selected'));
  delete card.dataset.activeRow;
  delete card.dataset.activeColumn;
  card.querySelector('[data-active-cell-label]').textContent = 'Click a text box to edit that cell.';
  card.querySelectorAll('[data-cell-format]').forEach(button => { button.disabled = true; button.setAttribute('aria-pressed', 'false'); });
  card.querySelectorAll('[data-cell-answer-editor]').forEach(editor => editor.classList.add('is-hidden'));
}

function toggleContentTableCellFormat(button, draftId, tableIndex, format) {
  const cell = selectedContentTableCell(draftId, tableIndex);
  if (!cell) return;
  const enabled = cell.dataset[format] !== 'true';
  cell.dataset[format] = String(enabled);
  cell.classList.toggle(format === 'bold' ? 'is-bold' : 'is-indented', enabled);
  button.setAttribute('aria-pressed', String(enabled));
}

function setContentTableRowStyle(select, draftId, tableIndex, rowIndex) {
  const card = contentTableCard(draftId, tableIndex);
  const row = card?.querySelector(`tbody tr[data-row-index="${rowIndex}"]`);
  if (!row) return;
  row.dataset.rowStyle = select.value;
  row.className = `table-row-${select.value}`;
  const activeCell = selectedContentTableCell(draftId, tableIndex);
  if (activeCell) fillContentTableToolbar(card, activeCell);
}

function fillContentTableToolbar(card, cell) {
  if (!card || !cell) return;
  const tools = card.querySelector('.content-table-tools');
  const draftId = card.closest('.content-table-list')?.id.replace('contentTables_', '');
  const tableIndex = Number(card.dataset.tableIndex || 0);
  const type = cell.dataset.answerType || 'text';
  const typeControl = cell.querySelector('[data-editor-answer-type]');
  const sectionRow = card.querySelector(`tbody tr[data-row-index="${cell.dataset.rowIndex}"]`)?.dataset.rowStyle === 'section';
  tools.querySelectorAll('[data-cell-format]').forEach(button => { button.disabled = false; });
  typeControl.value = type;
  typeControl.disabled = sectionRow;
  cell.querySelector('[data-answer-type-note]').classList.toggle('is-hidden', !sectionRow);
  const choices = JSON.parse(cell.dataset.choices || '[]');
  const choiceList = cell.querySelector('[data-editor-choice-list]');
  choiceList.replaceChildren();
  (choices.length ? choices : ['']).forEach((choice, index) => {
    const item = document.createElement('div');
    item.className = 'content-table-choice-item';
    const input = document.createElement('input');
    input.className = 'input-field';
    input.type = 'text';
    input.value = choice;
    input.placeholder = `Choice ${index + 1}`;
    input.setAttribute('aria-label', `Dropdown choice ${index + 1}`);
    input.oninput = () => syncContentTableAnswer(draftId, tableIndex);
    input.onkeydown = event => handleContentTableChoiceEnter(event, draftId, tableIndex);
    const remove = document.createElement('button');
    remove.className = 'content-table-remove-cell';
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Remove choice ${index + 1}`);
    remove.onclick = () => removeContentTableChoice(remove, draftId, tableIndex);
    item.append(input, remove);
    choiceList.append(item);
  });
  cell.querySelector('[data-editor-answer-tolerance]').value = cell.dataset.tolerance || '0';
  cell.querySelector('[data-editor-answer-weight]').value = cell.dataset.weight || '1';
  updateContentTableAnswerFields(cell, type);
  updateContentTableCorrectAnswer(cell, type, choices, cell.dataset.answer || '', draftId, tableIndex);
}

function updateContentTableAnswerFields(tools, type) {
  const disabled = type === 'text';
  tools.querySelector('[data-answer-fields]').classList.toggle('is-hidden', disabled);
  tools.querySelector('[data-editor-answer-weight]').disabled = disabled;
  tools.querySelector('.content-table-answer-choices-field').classList.toggle('is-hidden', type !== 'select');
  tools.querySelector('.content-table-answer-tolerance-field').classList.toggle('is-hidden', type !== 'number');
  tools.querySelector('[data-editor-answer-tolerance]').disabled = disabled || type !== 'number';
  tools.querySelectorAll('[data-editor-choice-list] input, [data-editor-choice-list] button').forEach(control => { control.disabled = disabled || type !== 'select'; });
  tools.querySelector('.content-table-answer-choices-field > button').disabled = disabled || type !== 'select';
}

function updateContentTableCorrectAnswer(tools, type, choices, answer, draftId, tableIndex) {
  const wrap = tools.querySelector('[data-editor-answer-control]');
  const control = document.createElement(type === 'select' ? 'select' : 'input');
  control.className = 'input-field';
  control.dataset.editorAnswerCorrect = '';
  if (type === 'select') {
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Choose correct option';
    control.append(placeholder);
    choices.forEach(choice => {
      const option = document.createElement('option');
      option.value = choice;
      option.textContent = choice;
      control.append(option);
    });
    control.value = choices.includes(answer) ? answer : '';
    control.onchange = () => syncContentTableAnswer(draftId, tableIndex);
  } else {
    control.type = 'number';
    control.step = 'any';
    control.placeholder = 'Enter correct number';
    control.value = type === 'number' ? answer : '';
    control.oninput = () => syncContentTableAnswer(draftId, tableIndex);
  }
  control.disabled = type === 'text';
  wrap.replaceChildren(control);
}

function addContentTableChoice(draftId, tableIndex) {
  const list = selectedContentTableCell(draftId, tableIndex)?.querySelector('[data-editor-choice-list]');
  if (!list) return;
  const item = document.createElement('div');
  item.className = 'content-table-choice-item';
  const input = document.createElement('input');
  input.className = 'input-field';
  input.type = 'text';
  input.placeholder = `Choice ${list.children.length + 1}`;
  input.setAttribute('aria-label', `Dropdown choice ${list.children.length + 1}`);
  input.oninput = () => syncContentTableAnswer(draftId, tableIndex);
  input.onkeydown = event => handleContentTableChoiceEnter(event, draftId, tableIndex);
  const remove = document.createElement('button');
  remove.className = 'content-table-remove-cell';
  remove.type = 'button';
  remove.textContent = '×';
  remove.setAttribute('aria-label', `Remove choice ${list.children.length + 1}`);
  remove.onclick = () => removeContentTableChoice(remove, draftId, tableIndex);
  item.append(input, remove);
  list.append(item);
  input.focus();
}

function removeContentTableChoice(button, draftId, tableIndex) {
  const list = button.closest('[data-editor-choice-list]');
  button.closest('.content-table-choice-item')?.remove();
  if (!list?.children.length) addContentTableChoice(draftId, tableIndex);
  syncContentTableAnswer(draftId, tableIndex);
}

function handleContentTableChoiceEnter(event, draftId, tableIndex) {
  if (event.key !== 'Enter' || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
  event.preventDefault();
  const inputs = Array.from(event.currentTarget.closest('[data-editor-choice-list]').querySelectorAll('input'));
  const next = inputs[inputs.indexOf(event.currentTarget) + 1];
  if (next) {
    next.focus();
    next.select();
  } else {
    addContentTableChoice(draftId, tableIndex);
  }
}

function setContentTableAnswerType(select, draftId, tableIndex) {
  const card = contentTableCard(draftId, tableIndex);
  const cell = selectedContentTableCell(draftId, tableIndex);
  if (!card || !cell) return;
  if (card.querySelector(`tbody tr[data-row-index="${cell.dataset.rowIndex}"]`)?.dataset.rowStyle === 'section') {
    select.value = 'text';
    return;
  }
  const previousType = cell.dataset.answerType || 'text';
  if (previousType !== select.value) {
    cell.dataset.answer = '';
    cell.dataset.choices = '[]';
    cell.dataset.tolerance = '0';
    cell.dataset.weight = '1';
  }
  if (select.value === 'text') {
    delete cell.dataset.answerType;
    delete cell.dataset.answer;
    delete cell.dataset.choices;
    delete cell.dataset.tolerance;
    delete cell.dataset.weight;
  } else {
    cell.dataset.answerType = select.value;
    cell.dataset.answer ||= '';
    cell.dataset.choices ||= '[]';
    cell.dataset.tolerance ||= '0';
    cell.dataset.weight ||= '1';
    const tableAnswersToggle = document.getElementById(`useTableAnswers_${draftId}`);
    if (tableAnswersToggle) tableAnswersToggle.checked = true;
  }
  updateContentTableAnswerFields(cell, select.value);
  fillContentTableToolbar(card, cell);
  updateContentTableCellAnswer(cell);
  updateCorrectKeyUI(draftId);
}

function syncContentTableAnswer(draftId, tableIndex) {
  const card = contentTableCard(draftId, tableIndex);
  const cell = selectedContentTableCell(draftId, tableIndex);
  if (!card || !cell || !cell.dataset.answerType) return;
  const choices = Array.from(cell.querySelectorAll('[data-editor-choice-list] input')).map(input => input.value.trim()).filter(Boolean);
  const correctAnswer = cell.querySelector('[data-editor-answer-correct]').value.trim();
  cell.dataset.answer = cell.dataset.answerType === 'select' && !choices.includes(correctAnswer) ? '' : correctAnswer;
  cell.dataset.choices = JSON.stringify(choices);
  cell.dataset.tolerance = cell.querySelector('[data-editor-answer-tolerance]').value || '0';
  cell.dataset.weight = cell.querySelector('[data-editor-answer-weight]').value || '1';
  if (cell.dataset.answerType === 'select') updateContentTableCorrectAnswer(cell, 'select', choices, cell.dataset.answer, draftId, tableIndex);
  updateContentTableCellAnswer(cell);
  updateQuestionMarksSummary();
}

function updateContentTableCellAnswer(cell) {
  const preview = cell.querySelector('[data-cell-answer-preview]');
  if (!preview) return;
  preview.innerHTML = contentTableAnswerPreviewHTML({
    type: cell.dataset.answerType,
    answer: cell.dataset.answer || '',
    choices: JSON.parse(cell.dataset.choices || '[]'),
    tolerance: cell.dataset.tolerance || 0
  });
}

function handleContentTableEnter(event) {
  const current = event.target;
  const card = current?.closest?.('.content-table-card');
  if (!card) return;
  if (current.matches('.content-table-cell') && ['Enter', 'Tab'].includes(event.key) && !event.metaKey && !event.ctrlKey && !event.altKey) {
    const rows = card.querySelectorAll('tbody tr');
    const row = Number(current.closest('td').dataset.rowIndex);
    const column = Number(current.closest('td').dataset.columnIndex);
    let nextRow = row;
    let nextColumn = column;
    if (event.key === 'Enter') nextRow += event.shiftKey ? -1 : 1;
    else {
      nextColumn += event.shiftKey ? -1 : 1;
      if (nextColumn < 0) { nextRow -= 1; nextColumn = current.closest('tr').querySelectorAll('.content-table-cell').length - 1; }
      if (nextColumn >= current.closest('tr').querySelectorAll('.content-table-cell').length) { nextRow += 1; nextColumn = 0; }
    }
    if (nextRow >= 0 && nextRow < rows.length) {
      event.preventDefault();
      rows[nextRow].querySelector(`.content-table-cell[data-column-index="${nextColumn}"]`)?.focus();
    } else if (event.key === 'Enter' && !event.shiftKey && nextRow === rows.length) {
      event.preventDefault();
      const draftId = card.closest('.content-table-list')?.id?.replace('contentTables_', '');
      const tableIndex = Number(card.dataset.tableIndex || 0);
      addContentTableRow(draftId, tableIndex, column);
    } else if (event.key === 'Enter') {
      event.preventDefault();
    }
    return;
  }
  if (event.key !== 'Enter' || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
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
        <p class="advanced-panel-note">Edit the table directly. Select a cell to change its format or set a student answer.</p>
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
    <div class="advanced-grid matrix-column-editor" id="matrixColumns_${draftId}">
      ${columns.map((column, index) => `<div class="matrix-column-item"><label class="input-label" for="matrixCol_${draftId}_${escapeAttr(column.id || `c${index + 1}`)}">Column ${index + 1}</label><div class="matrix-column-control"><input class="input-field matrix-column-input" id="matrixCol_${draftId}_${escapeAttr(column.id || `c${index + 1}`)}" data-column-id="${escapeAttr(column.id || `c${index + 1}`)}" value="${escapeAttr(column.label || '')}">${columns.length > 2 ? `<button class="btn btn-ghost btn-sm force-logout-btn" type="button" onclick="removeMatrixColumn('${draftId}', this.parentElement.querySelector('input').dataset.columnId)" aria-label="Remove column ${index + 1}">Remove</button>` : ''}</div></div>`).join('')}
    </div>
    <button class="btn btn-outline btn-sm matrix-add-column" type="button" onclick="addMatrixColumn('${draftId}')">+ Column</button>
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
      <input class="input-field" id="matrixRowText_${draftId}_${escapeAttr(rowId)}" value="${escapeAttr(row.text || '')}" placeholder="Write statement or row label">
    </div>
    <div class="matrix-row-correct">
      ${(columns || []).map((column, colIndex) => {
        const columnId = column.id || `c${colIndex + 1}`;
        return `<label class="checkbox-group">
          <input type="radio" name="matrixCorrect_${draftId}_${escapeAttr(rowId)}" value="${escapeAttr(columnId)}" ${selectedColumnId === columnId ? 'checked' : ''}>
          ${escapeHTML(column.label || `Column ${colIndex + 1}`)}
        </label>`;
      }).join('')}
    </div>
    <button class="btn btn-ghost btn-sm force-logout-btn" type="button" onclick="removeMatrixRow('${draftId}', this.closest('[data-row-id]').dataset.rowId)">Remove</button>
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
      <button class="btn btn-ghost btn-sm force-logout-btn" type="button" onclick="removeScenarioPart('${draftId}', this.closest('[data-part-id]').dataset.partId)">Remove</button>
    </div>
    <div class="input-group">
      <label class="input-label">Prompt *</label>
      <input class="input-field" id="scenarioPrompt_${draftId}_${escapeAttr(partId)}" value="${escapeAttr(part.prompt || '')}" placeholder="Example: Enter closing inventory value">
    </div>
    <div class="advanced-grid four">
      <div class="input-group">
        <label class="input-label">Response</label>
        <select class="input-field" id="scenarioType_${draftId}_${escapeAttr(partId)}" onchange="toggleScenarioPartAnswer('${draftId}', this.closest('[data-part-id]').dataset.partId)">
          <option value="NUMERIC" ${responseType === 'NUMERIC' ? 'selected' : ''}>Numeric</option>
          <option value="WRITTEN" ${responseType === 'WRITTEN' ? 'selected' : ''}>Written</option>
        </select>
      </div>
      <div class="input-group">
        <label class="input-label">Marks</label>
        <input class="input-field" id="scenarioPoints_${draftId}_${escapeAttr(partId)}" type="number" min="1" max="100" value="${Number(part.points || 1)}">
      </div>
      <div class="input-group scenario-answer-field" id="scenarioAnswerWrap_${draftId}_${escapeAttr(partId)}">
        <label class="input-label">Answer</label>
        <input class="input-field" id="scenarioAnswer_${draftId}_${escapeAttr(partId)}" type="number" step="any" value="${escapeAttr(part.answer || '')}">
      </div>
      <div class="input-group scenario-answer-field" id="scenarioToleranceWrap_${draftId}_${escapeAttr(partId)}">
        <label class="input-label">Tolerance</label>
        <input class="input-field" id="scenarioTolerance_${draftId}_${escapeAttr(partId)}" type="number" min="0" step="any" value="${escapeAttr(part.tolerance || 0)}">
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
  const savedTableCells = (options.__contentTables || []).flatMap(table => table.answerCells || []);
  const points = type === 'table' && savedTableCells.length
    ? savedTableCells.reduce((sum, cell) => sum + Number(cell.weight || 1), 0)
    : Number(question.points || 1);
  const tableAnswersEnabled = type === 'table' || savedTableCells.length > 0;
  const remarkVideoUrl = question.remarkVideoUrl || '';
  const removeButton = questionDraftIds.length > 1
    ? `<button class="btn btn-ghost btn-sm force-logout-btn" onclick="removeQuestionDraft('${draftId}')">Remove</button>`
    : '';
  const optionKeys = Object.keys(answerOptionEntries(options)).sort();
  if (!optionKeys.length) optionKeys.push('A', 'B', 'C', 'D');
  while (optionKeys.length < 2) optionKeys.push(contentTableColumnLabel(optionKeys.length));
  const optionRows = optionKeys.map(key => `
    <div class="option-row" data-option-key="${escapeAttr(key)}">
      <span class="opt-key">${escapeAttr(key)}</span>
      <input class="input-field question-option-input" id="opt_${draftId}_${escapeAttr(key)}" aria-label="Option ${escapeAttr(key)}" placeholder="Option ${escapeAttr(key)} text" value="${escapeHTML(options[key] || '')}">
      ${optionKeys.length > 2 ? `<button class="btn btn-ghost btn-sm force-logout-btn" type="button" onclick="removeQuestionOption('${draftId}', this.closest('[data-option-key]').dataset.optionKey)" aria-label="Remove option ${escapeAttr(key)}">Remove</button>` : ''}
    </div>
  `).join('');
  const multiChecks = optionKeys.map(key => `
    <label class="checkbox-group">
      <input type="checkbox" id="ck_${draftId}_${escapeAttr(key)}" value="${escapeAttr(key)}" ${correctKeys.includes(key) ? 'checked' : ''}> Option ${escapeAttr(key)}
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
          <h3 data-answer-setup-heading>Answer setup</h3>
          <p data-answer-setup-description>Choose how students will respond and mark the correct answer.</p>
        </div>
      </div>
      <div id="tableAnswerMode_${draftId}" class="toggle-row exam-timer-toggle question-table-answer-mode is-hidden">
        <div>
          <div class="toggle-label">Use answers entered in the table</div>
          <div class="toggle-sub">Table answers and marks replace the separate answer options.</div>
        </div>
        <label class="toggle-switch">
          <input type="checkbox" id="useTableAnswers_${draftId}" aria-label="Use answers entered in the table" ${tableAnswersEnabled ? 'checked' : ''} onchange="toggleQuestionTableAnswerMode(this,'${draftId}')">
          <span class="toggle-slider" aria-hidden="true"></span>
        </label>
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
          <input class="input-field" id="qPoints_${draftId}" type="number" min="1" max="100" step="1" value="${type === 'table' ? 1 : points}">
        </div>
        <p id="tableMarksNote_${draftId}" class="table-marks-note is-hidden">Marks are the total of the answer cells in the table.</p>
      </div>

      <div id="answerOptionsUI_${draftId}" class="answer-options-panel">
        <div class="options-editor-label">Answer options</div>
        <div class="options-editor-grid" id="questionOptions_${draftId}">${optionRows}</div>
        <button class="btn btn-outline btn-sm question-add-option" type="button" onclick="addQuestionOption('${draftId}')">+ Add option</button>
      </div>

      <div id="singleKeyUI_${draftId}" class="answer-key-panel">
        <div class="input-group">
          <label class="input-label" for="correctKeySingle_${draftId}">Correct answer *</label>
          <select class="input-field" id="correctKeySingle_${draftId}">
            ${optionKeys.map(key => `<option value="${escapeAttr(key)}" ${correctKeys[0] === key ? 'selected' : ''}>${escapeHTML(key)}</option>`).join('')}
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

