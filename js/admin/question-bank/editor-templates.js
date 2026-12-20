function contentTableEditorTemplate(draftId, table, tableIndex) {
  const columns = table.columns.length ? table.columns : ['Particulars', 'Amount'];
  const rows = table.rows.length ? table.rows : [['', '']];
  const answerCells = table.answerCells || [];
  const rowStyles = table.rowStyles || [];
  const cellStyles = table.cellStyles || [];
  const answerCell = (rowIndex, columnIndex) => answerCells.find(cell => cell.row === rowIndex && cell.column === columnIndex) || {};
  const cellStyle = (rowIndex, columnIndex) => cellStyles.find(cell => cell.row === rowIndex && cell.column === columnIndex) || {};
  return `<div class="content-table-card" data-table-index="${tableIndex}" ${table.reference ? 'data-reference-table' : ''} data-table-id="${escapeAttr(table.id || `table${tableIndex + 1}`)}">
    <div class="content-table-head">
      <div class="content-table-title-group">
        <div class="content-table-title">Table ${tableIndex + 1}</div>
        <input class="input-field content-table-caption" onpaste="pasteQuestionWithBold(event)" value="${escapeAttr(table.caption || '')}" placeholder="Optional table title" onkeydown="handleContentTableEnter(event)">
      </div>
    </div>
    <div class="content-table-tools" role="toolbar" aria-label="Spreadsheet editing tools" data-table-tools="${tableIndex}">
      <div class="content-table-tool-actions">
        <div class="content-table-tool-group" role="group" aria-label="Table structure"><button class="btn btn-ghost btn-sm" type="button" onclick="addContentTableRow('${draftId}',${tableIndex})">+ Row</button><button class="btn btn-ghost btn-sm" type="button" onclick="addContentTableColumn('${draftId}',${tableIndex})">+ Column</button></div>
        <div class="content-table-tool-group" role="group" aria-label="Cell formatting"><button class="btn btn-ghost btn-sm" type="button" data-cell-format="bold" aria-pressed="false" disabled onclick="toggleContentTableCellFormat(this,'${draftId}',${tableIndex},'bold')">Bold</button><button class="btn btn-ghost btn-sm" type="button" data-cell-format="indent" aria-pressed="false" disabled onclick="toggleContentTableCellFormat(this,'${draftId}',${tableIndex},'indent')">Indent</button></div>
        ${!table.reference ? `<button class="btn btn-outline btn-sm" type="button" data-enable-table-answers onclick="enableContentTableAnswers('${draftId}', ${tableIndex})">Enable answer cells</button>
        <button class="btn btn-ghost btn-sm" type="button" data-table-key-toggle aria-expanded="false" onclick="toggleTableAnswerKey(this)">Answer key &amp; marks</button>` : ''}
        <button class="btn btn-ghost btn-sm" type="button" data-preview-trigger aria-expanded="false" onclick="openContentTablePreview('${draftId}',${tableIndex})">Preview</button>
      </div>
    </div>
    <div class="content-table-edit-workspace">
    <div class="content-table-scroll" role="region" aria-label="Scrollable table editor" tabindex="0">
      <table class="content-table-editor">
        <thead>
          <tr><th class="content-table-corner" aria-hidden="true"></th>${columns.map((column, columnIndex) => `<th scope="col">
            <div class="content-table-heading-cell">
              <span class="content-table-column-letter">${contentTableColumnLabel(columnIndex)}</span>
              <input class="input-field content-table-column" onpaste="pasteQuestionWithBold(event)" data-column-index="${columnIndex}" value="${escapeAttr(column)}" aria-label="Heading for column ${contentTableColumnLabel(columnIndex)}" onkeydown="handleContentTableEnter(event)">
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
              return `<td class="content-table-editor-cell ${styleClasses}" data-row-index="${rowIndex}" data-column-index="${columnIndex}" data-answer-type="${escapeAttr(answer.type || '')}" data-answer="${escapeAttr(answer.answer ?? '')}" data-choices="${escapeAttr(JSON.stringify(answer.choices || []))}" data-tolerance="${escapeAttr(answer.tolerance || 0)}" data-weight="${escapeAttr(answer.weight ?? 1)}" data-bold="${style.bold ? 'true' : 'false'}" data-indent="${style.indent ? 'true' : 'false'}" onclick="if(!event.target.closest('.content-table-cell, .content-table-answer-editor')) clearContentTableCellSelection(this,'${draftId}',${tableIndex})">
                <input class="input-field content-table-cell" onpaste="pasteQuestionWithBold(event)" data-column-index="${columnIndex}" value="${escapeAttr(row[columnIndex] || '')}" placeholder="Type here" aria-label="Row ${rowIndex + 1}, column ${columnIndex + 1}" onfocus="selectContentTableCell(this,'${draftId}',${tableIndex})" onkeydown="handleContentTableEnter(event)">
                <div data-cell-answer-preview>${answer.type ? contentTableAnswerPreviewHTML(answer) : ''}</div>
              </td>`;
            }).join('')}
          </tr>`).join('')}
        </tbody>
      </table>
    </div>
    <aside class="content-table-cell-settings">
      <h3>Cell settings</h3>
      <span class="content-table-active-cell" data-active-cell-label>Select a cell to edit it.</span>
                <div class="content-table-answer-editor is-hidden" data-cell-answer-editor>
                  <label data-cell-type-control>Answer type<select class="input-field" aria-label="Answer type" data-editor-answer-type onchange="setContentTableAnswerType(this,'${draftId}',${tableIndex})"><option value="text">None (text only)</option><option value="select">Dropdown answer</option><option value="number">Number answer</option></select></label>
                  <small class="content-table-answer-type-note is-hidden" data-answer-type-note>Section heading rows do not have student answer fields. Change the row style to Normal to add one.</small>
                  <div class="content-table-answer-fields is-hidden" data-answer-fields>
                    <label>Correct answer<span data-editor-answer-control></span></label>
                    <div class="content-table-answer-choices-field is-hidden"><span>Dropdown choices, one per box</span><div class="content-table-choice-list" data-editor-choice-list></div><button class="btn btn-ghost btn-sm" type="button" onclick="addContentTableChoice('${draftId}',${tableIndex})">+ Add choice</button></div>
                    <label class="content-table-answer-tolerance-field is-hidden">Accepted tolerance<input class="input-field" data-editor-answer-tolerance type="number" min="0" step="any" value="0" oninput="syncContentTableAnswer('${draftId}',${tableIndex})"></label>
                    <label>Marks<input class="input-field" data-editor-answer-weight type="number" min="0" step="0.01" value="1" oninput="syncContentTableAnswer('${draftId}',${tableIndex})"></label>
                  </div>
                </div>
    </aside>
    </div>
    <div class="content-table-preview-body" data-content-table-preview-body hidden></div>
    <section data-table-key aria-label="Answer key and marks" hidden></section>
  </div>`;
}

function toggleTableAnswerKey(button) {
  const card = button.closest('.content-table-card');
  const panel = card.querySelector('[data-table-key]');
  panel.hidden = !panel.hidden;
  card.querySelector('.content-table-edit-workspace').hidden = !panel.hidden;
  button.setAttribute('aria-expanded', String(!panel.hidden));
  button.textContent = panel.hidden ? 'Answer key & marks' : 'Back to table';
  if (!panel.hidden) renderTableAnswerKey(card);
}

function renderTableAnswerKey(card) {
  const panel = card.querySelector('[data-table-key]');
  const columns = [...card.querySelectorAll('.content-table-column')];
  const rows = [...card.querySelectorAll('.content-table-edit-workspace tbody tr')];
  panel.innerHTML = `<p class="muted-note">Make blank cells editable by column, then enter expected answers and marks. Set marks to 0 for working cells.</p>
    <div class="content-table-scroll"><table class="table-key-grid"><thead><tr>${columns.map((column, index) => `<th scope="col">
      ${formatQuestionText(column.value || contentTableColumnLabel(index))}
      <button class="btn btn-outline btn-sm" type="button" onclick="enableTableAnswerColumn(this, ${index})">Make blanks editable</button>
    </th>`).join('')}<th scope="col">Row marks</th></tr></thead>
    <tbody>${rows.map((row, rowIndex) => `<tr>${[...row.querySelectorAll('.content-table-editor-cell')].map((cell, columnIndex) => {
      const name = `row ${rowIndex + 1}, column ${columns[columnIndex].value || columnIndex + 1}`;
      const { answerType, answer, weight } = cell.dataset;
      if (!answerType) return `<td>${formatQuestionText(cell.querySelector('.content-table-cell').value)}</td>`;
      return `<td><div class="table-key-fields">
        ${answerType === 'select' ? `<select class="input-field" data-key-answer aria-label="Expected answer for ${escapeAttr(name)}"><option value="">Choose…</option>${JSON.parse(cell.dataset.choices || '[]').map(choice => `<option value="${escapeAttr(choice)}" ${choice === answer ? 'selected' : ''}>${escapeHTML(choice)}</option>`).join('')}</select>` : `<input class="input-field" data-key-answer type="number" step="any" aria-label="Expected answer for ${escapeAttr(name)}" placeholder="Answer" value="${escapeAttr(answer)}">`}
        <input class="input-field" data-key-weight type="number" min="0" step="0.01" aria-label="Marks for ${escapeAttr(name)}" value="${escapeAttr(weight ?? 1)}">
      </div></td>`;
    }).join('')}<td data-key-row-marks></td></tr>`).join('')}</tbody></table></div>
    <p class="muted-note">Table total <output data-key-total></output> marks</p>`;
  panel.oninput = event => {
    const field = event.target;
    const td = field.closest('td');
    if (!td) return;
    const cell = rows[td.parentElement.sectionRowIndex].querySelectorAll('.content-table-editor-cell')[td.cellIndex];
    if (field.matches('[data-key-answer]')) cell.dataset.answer = field.value;
    if (field.matches('[data-key-weight]')) cell.dataset.weight = field.value || '0';
    updateContentTableCellAnswer(cell);
    updateTableKeyTotals(card);
  };
  panel.onpaste = event => {
    if (!event.target.matches('input[data-key-answer]')) return;
    const text = event.clipboardData?.getData('text/plain').trimEnd();
    if (!text || !/[\t\n]/.test(text)) return;
    event.preventDefault();
    const startCell = event.target.closest('td');
    const keyRows = panel.querySelectorAll('tbody tr');
    const updates = text.split(/\r?\n/).flatMap((line, row) => line.split('\t').map((value, column) => ({
      field: keyRows[startCell.parentElement.sectionRowIndex + row]?.cells[startCell.cellIndex + column]?.querySelector('input[data-key-answer]'),
      value: value.trim().replace(/^\(([\d,.]+)\)$/, '-$1').replace(/,(?=\d{3}(?:\D|$))/g, '')
    })));
    if (updates.some(({ field, value }) => value && (!field || !Number.isFinite(Number(value))))) {
      showToast('Paste numbers into editable numeric answer cells.', 'error');
      return;
    }
    for (const { field, value } of updates) {
      if (!field) continue;
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }
  };
  updateTableKeyTotals(card);
}

function enableTableAnswerColumn(button, column) {
  const card = button.closest('.content-table-card');
  for (const cell of card.querySelectorAll(`.content-table-editor-cell[data-column-index="${column}"]`)) {
    const row = cell.closest('tr');
    if (cell.dataset.answerType || row.dataset.rowStyle === 'section' || cell.querySelector('.content-table-cell').value.trim()) continue;
    if (![...row.querySelectorAll('.content-table-cell')].some(input => input.value.trim())) continue;
    cell.dataset.answerType = 'number';
    cell.dataset.weight = '0';
    updateContentTableCellAnswer(cell);
  }
  renderTableAnswerKey(card);
  card.querySelectorAll('[data-table-key] thead button')[column]?.focus();
}

function updateTableKeyTotals(card) {
  const totals = [...card.querySelectorAll('.content-table-edit-workspace tbody tr')]
    .map(row => [...row.querySelectorAll('.content-table-editor-cell[data-answer-type]:not([data-answer-type=""])')]
      .reduce((sum, cell) => sum + Number(cell.dataset.weight ?? 1), 0));
  card.querySelectorAll('[data-key-row-marks]').forEach((cell, index) => { cell.textContent = formatMarks(totals[index]); });
  card.querySelector('[data-key-total]').value = formatMarks(totals.reduce((sum, marks) => sum + marks, 0));
  updateQuestionMarksSummary();
}

function openContentTablePreview(draftId, tableIndex) {
  const card = contentTableCard(draftId, tableIndex);
  const preview = card?.querySelector('[data-content-table-preview-body]');
  const trigger = card?.querySelector('[data-preview-trigger]');
  const table = card?.querySelector('.content-table-editor')?.cloneNode(true);
  if (!preview || !trigger || !table) return;
  if (!preview.hidden) {
    preview.hidden = true;
    preview.replaceChildren();
    card.classList.remove('is-previewing');
    trigger.textContent = 'Preview';
    trigger.setAttribute('aria-expanded', 'false');
    return;
  }
  table.className = '';
  const tablePreview = document.createElement('div');
  tablePreview.className = table.querySelector('[data-answer-type]:not([data-answer-type=""])')
    ? 'question-content-table table-with-answers' : 'question-content-table';
  const caption = card.querySelector('.content-table-caption')?.value.trim();
  if (caption) {
    const title = document.createElement('div');
    title.className = 'question-content-table-caption';
    title.innerHTML = formatQuestionText(caption);
    tablePreview.append(title);
  }
  table.querySelector('thead .content-table-corner')?.remove();
  table.querySelectorAll('thead th').forEach(heading => {
    heading.innerHTML = formatQuestionText(heading.querySelector('input')?.value);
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
        promptText.innerHTML = formatQuestionText(prompt);
        content.append(promptText);
      }
      cell.append(content);
      if (!prompt) cell.classList.add('table-answer-cell');
    } else if (textInput) {
      cell.innerHTML = formatQuestionText(prompt);
    }
    if (cell.dataset.answerType === 'select') {
      const select = document.createElement('select');
      select.className = 'table-answer-select';
      select.setAttribute('aria-label', 'Dropdown answer preview');
      select.add(new Option('', ''));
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
  tablePreview.insertAdjacentHTML('beforeend', tableFollowUpHTML(document.getElementById(`tableFollowUp_${draftId}_${tableIndex}`)?.value));
  preview.replaceChildren(tablePreview);
  preview.hidden = false;
  card.classList.add('is-previewing');
  trigger.textContent = 'Back to editing';
  trigger.setAttribute('aria-expanded', 'true');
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
  card.querySelector('[data-cell-answer-editor]').classList.remove('is-hidden');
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
  card.querySelector('[data-cell-answer-editor]').classList.add('is-hidden');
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
  const editor = card.querySelector('[data-cell-answer-editor]');
  const tools = card.querySelector('.content-table-tools');
  const draftId = card.closest('.content-table-list')?.id.replace('contentTables_', '');
  const tableIndex = Number(card.dataset.tableIndex || 0);
  const type = cell.dataset.answerType || 'text';
  const typeControl = editor.querySelector('[data-editor-answer-type]');
  const sectionRow = card.querySelector(`tbody tr[data-row-index="${cell.dataset.rowIndex}"]`)?.dataset.rowStyle === 'section';
  tools.querySelectorAll('[data-cell-format]').forEach(button => { button.disabled = false; });
  typeControl.value = type;
  typeControl.disabled = sectionRow;
  editor.querySelector('[data-answer-type-note]').classList.toggle('is-hidden', !sectionRow);
  const choices = JSON.parse(cell.dataset.choices || '[]');
  const choiceList = editor.querySelector('[data-editor-choice-list]');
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
  editor.querySelector('[data-editor-answer-tolerance]').value = cell.dataset.tolerance || '0';
  editor.querySelector('[data-editor-answer-weight]').value = cell.dataset.weight || '1';
  updateContentTableAnswerFields(editor, type);
  updateContentTableCorrectAnswer(editor, type, choices, cell.dataset.answer || '', draftId, tableIndex);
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
  control.setAttribute('aria-label', 'Correct answer');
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
  const list = contentTableCard(draftId, tableIndex)?.querySelector('[data-editor-choice-list]');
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

function enableContentTableAnswers(draftId, tableIndex) {
  const card = contentTableCard(draftId, tableIndex);
  const field = document.getElementById(`qType_${draftId}`);
  if (!card || !field || card.hasAttribute('data-reference-table')) return;
  if (!Array.from(field.options).some(option => option.value === 'table')) {
    const option = new Option('Fill-in table', 'table');
    option.hidden = true;
    field.add(option);
  }
  field.value = 'table';
  updateCorrectKeyUI(draftId);
  card.querySelector('tr:not([data-row-style="section"]) .content-table-cell')?.focus();
}

function setContentTableAnswerType(select, draftId, tableIndex) {
  const card = contentTableCard(draftId, tableIndex);
  const cell = selectedContentTableCell(draftId, tableIndex);
  if (!card || !cell || card.hasAttribute('data-reference-table') || !useTableAnswers(draftId)) return;
  if (card.querySelector(`tbody tr[data-row-index="${cell.dataset.rowIndex}"]`)?.dataset.rowStyle === 'section') {
    select.value = 'text';
    return;
  }
  const previousType = cell.dataset.answerType || 'text';
  if (previousType !== select.value) {
    cell.dataset.answer = '';
    cell.dataset.choices = '[]';
    cell.dataset.tolerance = '0';
    if (previousType === 'text') cell.dataset.weight = '1';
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
  }
  fillContentTableToolbar(card, cell);
  updateContentTableCellAnswer(cell);
  updateCorrectKeyUI(draftId);
}

function syncContentTableAnswer(draftId, tableIndex) {
  const card = contentTableCard(draftId, tableIndex);
  const cell = selectedContentTableCell(draftId, tableIndex);
  if (!card || !cell || !cell.dataset.answerType) return;
  const editor = card.querySelector('[data-cell-answer-editor]');
  const choices = Array.from(editor.querySelectorAll('[data-editor-choice-list] input')).map(input => input.value.trim()).filter(Boolean);
  const correctAnswer = editor.querySelector('[data-editor-answer-correct]').value.trim();
  cell.dataset.answer = cell.dataset.answerType === 'select' && !choices.includes(correctAnswer) ? '' : correctAnswer;
  cell.dataset.choices = JSON.stringify(choices);
  cell.dataset.tolerance = editor.querySelector('[data-editor-answer-tolerance]').value || '0';
  cell.dataset.weight = editor.querySelector('[data-editor-answer-weight]').value || '0';
  if (cell.dataset.answerType === 'select') updateContentTableCorrectAnswer(editor, 'select', choices, cell.dataset.answer, draftId, tableIndex);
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
  }
}

function contentTableSummaries(draftId, tables, reference = false) {
  return tables.map((table, index) => {
    if (Boolean(table.reference) !== reference) return '';
    const cells = table.answerCells || [];
    const cellStyles = new Map((table.cellStyles || []).map(style => [`${style.row}:${style.column}`, style]));
    const marks = Number(cells.reduce((sum, cell) => sum + Number(cell.weight ?? 1), 0).toFixed(2));
    return `<div class="question-table-entry">
  <div class="question-table-summary">
    <div><strong>${formatQuestionText(table.caption || `Table ${index + 1}`)}</strong>
    <span class="muted-note">${table.rows.length} rows × ${table.columns.length} columns${cells.length ? ` · ${marks} ${marks === 1 ? 'mark' : 'marks'}` : ''}</span></div>
    <div class="row-actions">
      ${cells.length ? `<button class="btn btn-outline btn-sm" type="button" onclick="openContentTableEditor('${draftId}', ${index}, false, false, true)">Answer key &amp; marks</button>` : ''}
      <button class="btn btn-outline btn-sm" type="button" data-edit-table="${index}" onclick="openContentTableEditor('${draftId}', ${index})">Edit table</button>
      <button class="btn btn-ghost btn-sm force-logout-btn" type="button" onclick="removeContentTable('${draftId}', ${index})">Remove</button>
    </div>
  </div>
    <div class="question-content-table table-with-answers">
      <div class="question-content-table-scroll" role="region" aria-label="${escapeAttr(table.caption || `Table ${index + 1}`)}" tabindex="0">
        <table>
          <thead><tr>${table.columns.map(column => `<th scope="col">${formatQuestionText(column)}</th>`).join('')}</tr></thead>
          <tbody>${table.rows.map((row, rowIndex) => `<tr class="table-row-${escapeAttr(table.rowStyles?.[rowIndex] || 'normal')}">${table.columns.map((_, columnIndex) => {
            const style = cellStyles.get(`${rowIndex}:${columnIndex}`);
            return `<td class="${style?.bold ? 'table-cell-bold' : ''} ${style?.indent ? 'table-cell-indent' : ''}">${formatQuestionText(row[columnIndex])}</td>`;
          }).join('')}</tr>`).join('')}</tbody>
        </table>
      </div>
    </div>
    <div class="content-table-follow-up-field">
      <div class="question-toolbar-actions"><label for="tableFollowUp_${draftId}_${index}">Text under this table <small>(optional)</small></label> ${questionBoldButton(`tableFollowUp_${draftId}_${index}`, 'text under this table')}</div>
      <textarea class="input-field content-table-follow-up-input" id="tableFollowUp_${draftId}_${index}" onpaste="pasteQuestionWithBold(event)" rows="3" maxlength="4000" placeholder="Add a question or instruction about this table">${escapeHTML(table.followUpText || '')}</textarea>
    </div>
  </div>`;
  }).join('');
}

function questionContentTablesTemplate(draftId, question={}) {
  const tables = questionContentTables(question);
  return `<div class="question-content-table-panel">
    <div id="tableSummaries_${draftId}">${contentTableSummaries(draftId, tables)}</div>
    <button class="btn btn-outline btn-sm" type="button" data-add-table onclick="addContentTable('${draftId}')">+ Add table</button>
    <div class="content-table-follow-up-field">
      <div class="question-toolbar-actions"><label for="tablesFollowUp_${draftId}">Text below table <small>(optional)</small></label> ${questionBoldButton(`tablesFollowUp_${draftId}`, 'text below table')}</div>
      <textarea class="input-field content-table-follow-up-input" id="tablesFollowUp_${draftId}" rows="1" maxlength="4000" onpaste="pasteQuestionWithBold(event)" placeholder="Add text after the table or table photo">${escapeHTML(question.options?.__tablesFollowUpText || '')}</textarea>
    </div>
    <dialog class="content-table-edit-dialog" id="tableEditor_${draftId}" aria-labelledby="tableEditorTitle_${draftId}">
      <header class="content-table-preview-head"><h2 id="tableEditorTitle_${draftId}">Edit table</h2></header>
      <div id="contentTables_${draftId}" class="content-table-list content-table-edit-body">
        ${tables.map((table, index) => contentTableEditorTemplate(draftId, table, index)).join('')}
      </div>
      <form class="content-table-edit-footer" method="dialog">
        <button class="btn btn-outline" type="submit" value="cancel">Cancel</button>
        <button class="btn btn-primary" type="submit" value="apply">Apply to draft</button>
      </form>
    </dialog>
  </div>`;
}

function numericAnswerTemplate(draftId, question={}) {
  const options = question.options || {};
  const answer = options.answer || question.correctKeys?.[0] || '';
  const tolerance = options.tolerance || 0;
  return `<div id="numericKeyUI_${draftId}" class="advanced-answer-panel is-hidden">
    <h4 class="options-editor-label">Numeric answer</h4>
    <div class="advanced-grid two">
      <div class="input-group">
        <label class="input-label" for="numericAnswer_${draftId}">Correct number *</label>
        <input class="input-field" id="numericAnswer_${draftId}" type="number" step="any" value="${escapeAttr(answer)}" placeholder="Example: 12500">
      </div>
      <div class="input-group">
        <label class="input-label" for="numericTolerance_${draftId}">Accepted tolerance</label>
        <input class="input-field" id="numericTolerance_${draftId}" type="number" step="any" min="0" value="${escapeAttr(tolerance)}" placeholder="0">
      </div>
    </div>
  </div>`;
}

function matrixAnswerTemplate(draftId, question={}) {
  const options = question.options || {};
  const rows = matrixRows(options);
  const cents = Math.round(Number(question.points || 1) * 100);
  const columns = matrixColumns(options);
  const correct = new Map((question.correctKeys || []).map(item => String(item).split(':')).filter(parts => parts.length >= 2).map(([rowId, columnId]) => [rowId, columnId]));
  return `<div id="matrixKeyUI_${draftId}" class="advanced-answer-panel matrix-editor is-hidden">
    <div class="advanced-panel-head">
      <p class="advanced-panel-note" id="matrixHint_${draftId}">Name the answer columns, enter each statement, then select one correct answer per row.</p>
      <button class="btn btn-outline btn-sm" type="button" onclick="openMatrixPreview('${draftId}')">Student preview</button>
    </div>
    <div class="matrix-editor-scroll" role="region" aria-label="Classification grid editor" tabindex="0">
      <table class="matrix-editor-table" aria-describedby="matrixHint_${draftId}">
        <thead>
          <tr id="matrixColumns_${draftId}">
            <th scope="col">Statement</th>
            ${columns.map((column, index) => {
              const id = escapeAttr(column.id || `c${index + 1}`);
              return `<th scope="col">
                <div class="matrix-column-control">
                  <input class="input-field matrix-column-input" id="matrixCol_${draftId}_${id}" aria-label="Answer column ${index + 1}" data-column-id="${id}" oninput="updateMatrixColumnLabels('${draftId}', this)" value="${escapeAttr(column.label || '')}">
                  ${columns.length > 2 ? `<button class="btn btn-ghost btn-sm" type="button" onclick="removeMatrixColumn('${draftId}', this.previousElementSibling.dataset.columnId)" aria-label="Remove answer column ${index + 1}">×</button>` : ''}
                </div>
              </th>`;
            }).join('')}
            <th scope="col">Marks</th>
            <th scope="col"><button class="btn btn-outline btn-sm" type="button" onclick="addMatrixColumn('${draftId}')">+ Column</button></th>
          </tr>
        </thead>
        <tbody id="matrixRows_${draftId}">
          ${rows.map((row, index) => matrixRowTemplate(draftId, { ...row, points: row.points ?? (Math.floor(cents / rows.length) + Number(index < cents % rows.length)) / 100 }, index, columns, correct.get(row.id))).join('')}
        </tbody>
      </table>
    </div>
    <button class="btn btn-outline btn-sm matrix-add-statement" type="button" onclick="addMatrixRow('${draftId}')">+ Add statement</button>
    <dialog class="content-table-preview" id="matrixPreview_${draftId}" aria-label="Classification grid preview">
      <div class="content-table-preview-head"><h2>Student preview</h2><button class="btn btn-ghost btn-sm" type="button" onclick="this.closest('dialog').close()">Close</button></div>
      <div class="content-table-preview-body" data-matrix-preview></div>
    </dialog>
  </div>`;
}

function matrixRowTemplate(draftId, row, index, columns, selectedColumnId) {
  const rowId = row.id || `r${index + 1}`;
  return `<tr class="matrix-row-item" data-row-id="${escapeAttr(rowId)}">
    <th scope="row">
      <input class="input-field matrix-statement-input" id="matrixRowText_${draftId}_${escapeAttr(rowId)}" aria-label="Statement ${index + 1}" value="${escapeAttr(row.text || '')}" placeholder="Enter a statement">
    </th>
    ${columns.map((column, colIndex) => {
      const columnId = column.id || `c${colIndex + 1}`;
      return `<td class="matrix-row-correct"><label>
        <input type="radio" name="matrixCorrect_${draftId}_${escapeAttr(rowId)}" value="${escapeAttr(columnId)}" ${selectedColumnId === columnId ? 'checked' : ''}>
        <span class="sr-only">${escapeHTML(column.label || `Column ${colIndex + 1}`)}</span>
      </label></td>`;
    }).join('')}
    <td><input class="input-field matrix-row-marks" type="number" min="0" max="100" step="0.01" aria-label="Marks for statement ${index + 1}" value="${escapeAttr(row.points ?? 1)}"></td>
    <td><button class="btn btn-ghost btn-sm matrix-remove-statement" type="button" onclick="removeMatrixRow('${draftId}', this.closest('[data-row-id]').dataset.rowId)" aria-label="Remove statement ${index + 1}">Remove</button></td>
  </tr>`;
}

function scenarioAnswerTemplate(draftId, question={}) {
  const parts = scenarioParts(question.options || {});
  return `<div id="scenarioKeyUI_${draftId}" class="advanced-answer-panel is-hidden">
    <div class="advanced-panel-head">
      <div>
        <h4 class="options-editor-label">Answer groups</h4>
        <p class="advanced-panel-note">Set the response type and marks for each part.</p>
      </div>
    </div>
    <div class="scenario-part-editor" id="scenarioParts_${draftId}">
      ${parts.map((part, index) => scenarioPartTemplate(draftId, part, index)).join('')}
    </div>
      <button class="btn btn-outline btn-sm" type="button" onclick="addScenarioPart('${draftId}')">+ Add answer group</button>
  </div>`;
}

function scenarioPartTemplate(draftId, part, index) {
  const partId = part.id || `p${index + 1}`;
  const responseType = String(part.responseType || 'NUMERIC').toUpperCase();
  return `<div class="scenario-part-item" data-part-id="${escapeAttr(partId)}">
    <div class="scenario-part-head">
      <strong data-scenario-group-title>Group ${index + 1}</strong>
      <button class="btn btn-ghost btn-sm force-logout-btn" type="button" onclick="removeScenarioPart('${draftId}', this.closest('[data-part-id]').dataset.partId)">Remove</button>
    </div>
    <div class="input-group">
      <div class="question-toolbar-actions">
        <label class="input-label" for="scenarioPrompt_${draftId}_${escapeAttr(partId)}">Group prompt</label>
        ${questionBoldButton(`scenarioPrompt_${draftId}_${partId}`, `group ${index + 1} prompt`)}
      </div>
      <input class="input-field" id="scenarioPrompt_${draftId}_${escapeAttr(partId)}" value="${escapeAttr(part.prompt || '')}" placeholder="Optional for choice groups">
    </div>
    <div class="advanced-grid four">
      <div class="input-group">
        <label class="input-label" for="scenarioType_${draftId}_${escapeAttr(partId)}">Response</label>
        <select class="input-field" id="scenarioType_${draftId}_${escapeAttr(partId)}" onchange="toggleScenarioPartAnswer('${draftId}', this.closest('[data-part-id]').dataset.partId)">
          <option value="SINGLE" ${responseType === 'SINGLE' ? 'selected' : ''}>Single answer</option>
          <option value="MULTI" ${responseType === 'MULTI' ? 'selected' : ''}>Multiple answers</option>
          <option value="NUMERIC" ${responseType === 'NUMERIC' ? 'selected' : ''}>Numeric</option>
          <option value="WRITTEN" ${responseType === 'WRITTEN' ? 'selected' : ''}>Written</option>
        </select>
      </div>
      <div class="input-group">
        <label class="input-label" for="scenarioPoints_${draftId}_${escapeAttr(partId)}">Group marks</label>
        <input class="input-field" id="scenarioPoints_${draftId}_${escapeAttr(partId)}" type="number" min="0.01" step="0.01" max="100" value="${Number(part.points || 1)}">
      </div>
      <div class="input-group scenario-answer-field" id="scenarioAnswerWrap_${draftId}_${escapeAttr(partId)}">
        <label class="input-label" for="scenarioAnswer_${draftId}_${escapeAttr(partId)}">Answer</label>
        <input class="input-field" id="scenarioAnswer_${draftId}_${escapeAttr(partId)}" type="number" step="any" value="${escapeAttr(part.answer || '')}">
      </div>
      <div class="input-group scenario-answer-field" id="scenarioToleranceWrap_${draftId}_${escapeAttr(partId)}">
        <label class="input-label" for="scenarioTolerance_${draftId}_${escapeAttr(partId)}">Tolerance</label>
        <input class="input-field" id="scenarioTolerance_${draftId}_${escapeAttr(partId)}" type="number" min="0" step="any" value="${escapeAttr(part.tolerance || 0)}">
      </div>
    </div>
    <div data-scenario-choices hidden>
      <p class="advanced-panel-note">Select the correct choice or choices.</p>
      <details><summary onpointerdown="event.preventDefault()">Paste answer list</summary>
        <label>Answer list<textarea class="input-field" rows="3"></textarea></label>
        <button class="btn btn-outline btn-sm" type="button" onclick="fillScenarioChoices(this)">Fill choices</button>
      </details>
      <div data-scenario-choice-list>
        ${(part.choices || ['', '']).map((choice, choiceIndex) => scenarioChoiceRow(choice, choiceIndex, part.correctChoices?.includes(String(choiceIndex)))).join('')}
      </div>
      <button class="btn btn-outline btn-sm" type="button" onclick="addScenarioChoice(this)">+ Add option</button>
    </div>
  </div>`;
}

function scenarioChoiceRow(choice, index, checked = false) {
  const label = contentTableColumnLabel(index);
  return `<div class="option-row">
    <span class="opt-key">${label}</span>
    <input class="input-field question-option-input" type="text" data-scenario-choice aria-label="Option ${label}" value="${escapeAttr(choice)}">
    <label class="question-choice-key scenario-choice-key">
      <input type="checkbox" data-scenario-correct aria-label="Mark option ${label} correct" ${checked ? 'checked' : ''}>
      <span aria-hidden="true">Correct</span>
    </label>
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
    ? savedTableCells.reduce((sum, cell) => sum + Number(cell.weight ?? 1), 0)
    : Number(question.points || 1);
  const tableAnswersEnabled = type === 'table';
  const caseId = options.__caseId || '';
  const caseStart = caseId && Object.hasOwn(options, '__caseTitle');
  const remarkVideoUrl = question.remarkVideoUrl || '';
  const removeButton = questionDraftIds.length > 1 && !caseStart && !(typeof editedCaseTasks !== 'undefined' && editedCaseTasks.has(draftId))
    ? `<button class="btn btn-ghost btn-sm force-logout-btn" onclick="removeQuestionDraft('${draftId}')">Remove</button>`
    : '';
  const optionKeys = Object.keys(answerOptionEntries(options)).sort();
  if (!optionKeys.length) optionKeys.push('A', 'B', 'C', 'D');
  while (optionKeys.length < 2) optionKeys.push(contentTableColumnLabel(optionKeys.length));
  const optionRows = optionKeys.map(key => `
    <div class="option-row" data-option-key="${escapeAttr(key)}">
      <span class="opt-key" data-option-label="${escapeAttr(key)}">${escapeHTML(questionOptionLabel(key, options))}</span>
      <input class="input-field question-option-input" id="opt_${draftId}_${escapeAttr(key)}" aria-label="Option ${escapeAttr(questionOptionLabel(key, options))}" placeholder="Option ${escapeAttr(questionOptionLabel(key, options))} text" value="${escapeHTML(options[key] || '')}">
      ${questionBoldButton(`opt_${draftId}_${key}`, `option ${questionOptionLabel(key, options)}`)}
      <label class="question-choice-key" data-choice-mode="single">
        <input type="radio" aria-label="Correct choice ${escapeAttr(questionOptionLabel(key, options))}" name="singleCorrect_${draftId}" value="${escapeAttr(key)}" ${correctKeys[0] === key ? 'checked' : ''}>
        <span aria-hidden="true">Correct</span>
      </label>
      <label class="question-choice-key" data-choice-mode="multi">
        <input type="checkbox" aria-label="Correct choice ${escapeAttr(questionOptionLabel(key, options))}" id="ck_${draftId}_${escapeAttr(key)}" value="${escapeAttr(key)}" ${correctKeys.includes(key) ? 'checked' : ''}>
        <span aria-hidden="true">Correct</span>
      </label>
      ${optionKeys.length > 2 ? `<button class="btn btn-ghost btn-sm force-logout-btn" type="button" onclick="removeQuestionOption('${draftId}', this.closest('[data-option-key]').dataset.optionKey)" aria-label="Remove option ${escapeAttr(key)}">Remove</button>` : ''}
    </div>
  `).join('');
  const responseSettings = `<div class="question-draft-meta-row">
        <div class="input-group">
          <label class="input-label" for="qType_${draftId}">${caseId ? 'Task type' : 'Response type'}</label>
          <select class="input-field" id="qType_${draftId}" onchange="updateCorrectKeyUI('${draftId}')">
            <option value="single" ${type === 'single' ? 'selected' : ''}>Single answer</option>
            <option value="multi" ${type === 'multi' ? 'selected' : ''}>Multiple answers</option>
            <option value="numeric" ${type === 'numeric' ? 'selected' : ''}>Numeric calculation</option>
            <option value="written" ${type === 'written' ? 'selected' : ''}>Written response</option>
            ${type === 'true_false' ? '<option value="true_false" selected>True / False (existing question)</option>' : ''}
            <option value="matrix" ${type === 'matrix' ? 'selected' : ''}>Classification grid</option>
            <option value="scenario" ${type === 'scenario' ? 'selected' : ''}>Grouped choices</option>
            ${tableAnswersEnabled ? '<option value="table" hidden selected>Fill-in table</option>' : ''}
          </select>
        </div>
        <div class="input-group question-marks-field">
          <label class="input-label" id="qMarksLabel_${draftId}" for="qPoints_${draftId}">Marks</label>
          <input class="input-field" id="qPoints_${draftId}" type="number" min="${caseId ? 0.01 : 1}" max="100" step="${caseId ? 0.01 : 1}" value="${type === 'table' ? 1 : points}">
          <input class="input-field" id="qCalculatedMarks_${draftId}" aria-labelledby="qMarksLabel_${draftId}" type="text" readonly hidden>
        </div>
      </div>`;
  return `<section class="question-draft-card" id="questionCard_${draftId}" data-draft-id="${draftId}" ${caseId ? 'data-case-task' : ''}>
    <div class="question-draft-head">
      <div>
        <div class="question-draft-label">${caseId ? `Task ${questionDraftIds.indexOf(draftId) + 1}` : `Question ${number}`}</div>
      </div>
      <input type="hidden" id="qSection_${draftId}" value="${options.__sectionStart === 'B' ? 'B' : options.__sectionStart === 'A' ? 'A' : ''}">
      ${options.__sectionStart === 'B' ? '<span class="badge badge-grey">Starts Section B</span>' : ''}
      ${removeButton}
    </div>

    <input type="hidden" id="qCaseId_${draftId}" value="${escapeAttr(caseId)}">
    ${caseStart ? `<fieldset class="question-editor-block question-case-background">
      <legend>Shared background</legend>
      <div class="question-toolbar-actions"><label class="input-label" for="qCaseTitle_${draftId}">Case title</label> ${questionBoldButton(`qCaseTitle_${draftId}`, 'case title')}</div>
      <input class="input-field" id="qCaseTitle_${draftId}" maxlength="120" value="${escapeAttr(options.__caseTitle || '')}">
      <div class="question-toolbar-actions"><label class="input-label" for="qCaseBackground_${draftId}">Background text</label> ${questionBoldButton(`qCaseBackground_${draftId}`, 'background text')}</div>
      <textarea class="input-field" id="qCaseBackground_${draftId}" rows="5" maxlength="8000" onpaste="pasteQuestionWithBold(event,'${draftId}','caseImage')">${escapeHTML(options.__caseBackground || '')}</textarea>
      ${questionImageUploadTemplate(draftId, 'caseImage', 'Background photo', options.__caseImage || '')}
      <div class="question-toolbar-actions"><label class="input-label" for="caseImageFollowUp_${draftId}">Text below background photo <small>(optional)</small></label> ${questionBoldButton(`caseImageFollowUp_${draftId}`, 'text below background photo')}</div>
      <textarea class="input-field" id="caseImageFollowUp_${draftId}" rows="2" maxlength="4000" onpaste="pasteQuestionWithBold(event)">${escapeHTML(options.__caseImageFollowUp || '')}</textarea>
      <div id="referenceTables_${draftId}">${contentTableSummaries(draftId, questionContentTables(question), true)}</div>
      <button class="btn btn-outline btn-sm" type="button" onclick="addContentTable('${draftId}', true)">+ Add reference table</button>
    </fieldset>` : ''}
    ${caseId ? responseSettings : ''}
    <div class="question-editor-layout">
    <div class="question-editor-block question-editor-prompt">
      <h3>${caseId ? 'Task prompt' : 'Prompt'}</h3>
      ${questionComposerTemplate(draftId, imageData, question.text || '', options.__imageFollowUpText)}
      ${questionContentTablesTemplate(draftId, question)}
      <details class="question-editor-explanation" ${question.remark || remarkImageData || remarkVideoUrl ? 'open' : ''}>
        <summary>Review explanation <span class="muted-note">(optional)</span></summary>
        <div class="input-group">
          <div class="question-toolbar-actions"><label class="input-label" for="qRemark_${draftId}">Teacher explanation</label> ${questionBoldButton(`qRemark_${draftId}`, 'teacher explanation')}</div>
          <textarea class="remark-editor-area" id="qRemark_${draftId}" placeholder="Write the solution method, reason, or examiner remark...">${escapeHTML(question.remark || '')}</textarea>
        </div>
        ${questionReviewMediaTemplate(draftId, remarkImageData, remarkVideoUrl, Boolean(question.updatedAt))}
      </details>
    </div>

    <div class="question-editor-block question-editor-response">
      <h3>${caseId ? 'Answer setup' : 'Response'}</h3>
      ${caseId ? '' : responseSettings}
      <div id="tableMarksNote_${draftId}" class="table-marks-note advanced-answer-panel is-hidden">
        <span>Use the table below the task prompt to set answer cells and marks.</span>
      </div>

      <div id="answerOptionsUI_${draftId}" class="answer-options-panel">
        <h4 class="options-editor-label">Choices and correct answers</h4>
        <p class="advanced-panel-note" data-choice-mode-note="single">Select one correct choice.</p>
        <p class="advanced-panel-note" data-choice-mode-note="multi">Select at least two correct choices.</p>
        <div class="question-choice-tools">
          <div>
            <label class="input-label" for="optionLabelStyle_${draftId}">Choice labels</label>
            <select class="input-field" id="optionLabelStyle_${draftId}" onchange="updateQuestionOptionLabels('${draftId}')">
              <option value="letters">A, B, C, D</option>
              <option value="roman" ${options.__optionLabelStyle === 'roman' ? 'selected' : ''}>i, ii, iii, iv</option>
            </select>
          </div>
          <details class="question-option-paste">
            <summary>Paste answer list</summary>
            <label class="input-label" for="optionPaste_${draftId}">Answer list</label>
            <textarea class="input-field" id="optionPaste_${draftId}" rows="4" aria-describedby="optionPasteHint_${draftId}"></textarea>
            <p class="muted-note" id="optionPasteHint_${draftId}">Use one answer per line. Letter, Roman numeral, and number labels are optional. Click Fill choices to apply the list and add any extra boxes.</p>
            <button class="btn btn-outline btn-sm" type="button" onclick="fillQuestionOptions('${draftId}')">Fill choices</button>
            <p class="muted-note" id="optionPasteStatus_${draftId}" role="status"></p>
          </details>
        </div>
        <div class="options-editor-grid" id="questionOptions_${draftId}">${optionRows}</div>
        <button class="btn btn-outline btn-sm question-add-option" type="button" onclick="addQuestionOption('${draftId}')">+ Add option</button>
      </div>

      <div id="trueFalseKeyUI_${draftId}" class="true-false-key-panel is-hidden">
        <h4 class="options-editor-label">Correct answer</h4>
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
        ${caseId ? '<textarea class="input-field" rows="2" placeholder="Student answer box" aria-label="Student answer box preview" disabled></textarea>' : ''}
      </div>
    </div>
    </div>
  </section>`;
}

function questionBoldButton(fieldId, label) {
  return `<button class="btn btn-ghost btn-sm question-toolbar-btn" type="button"
    data-bold-field="${escapeAttr(fieldId)}" aria-label="Bold ${escapeAttr(label)}"
    onmousedown="event.preventDefault()" onclick="boldQuestionSelection(this.dataset.boldField)">
    <strong aria-hidden="true">B</strong> Bold
  </button>`;
}

function questionComposerTemplate(draftId, imageData, text='', imageFollowUpText='') {
  return `<div class="question-composer">
    <div class="question-composer-box">
      <div class="question-toolbar-actions">
        <label class="input-label" for="qText_${draftId}">Question text</label>
        ${questionBoldButton(`qText_${draftId}`, 'question text')}
      </div>
      <textarea class="input-field question-composer-text" onpaste="pasteQuestionWithBold(event,'${draftId}','imageData')" id="qText_${draftId}" rows="3" placeholder="Write the question here, or add a question photo. Add a table when needed.">${escapeHTML(text)}</textarea>
      ${questionImageUploadTemplate(draftId, 'imageData', 'Question photo', imageData)}
      <details class="question-editor-photo" ${imageFollowUpText ? 'open' : ''}>
        <summary>Text below photo (optional)</summary>
      <div class="content-table-follow-up-field">
        <div class="question-toolbar-actions"><label for="imageFollowUp_${draftId}" class="sr-only">Text below photo</label> ${questionBoldButton(`imageFollowUp_${draftId}`, 'text below photo')}</div>
        <textarea class="input-field content-table-follow-up-input" id="imageFollowUp_${draftId}" onpaste="pasteQuestionWithBold(event)" rows="3" maxlength="4000" placeholder="Add a question or instruction below the image">${escapeHTML(imageFollowUpText)}</textarea>
      </div>
      </details>
    </div>
  </div>`;
}

