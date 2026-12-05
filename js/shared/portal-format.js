function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}

function escapeAttr(value) {
  return escapeHTML(value);
}

function formatQuestionText(value) {
  return escapeHTML(value).replace(/\*\*([\s\S]+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
}

function tableFollowUpHTML(value) {
  const text = String(value ?? '').trim();
  return text ? `<p class="question-content-table-follow-up">${formatQuestionText(text)}</p>` : '';
}

function answerOptionEntries(options={}) {
  return Object.fromEntries(Object.entries(options || {}).filter(([key]) => !String(key).startsWith('__')));
}

function matrixQuestionHTML(question, selected=[]) {
  const rows = Array.isArray(question.options?.rows) ? question.options.rows : [];
  const columns = Array.isArray(question.options?.columns) ? question.options.columns : [];
  const selectedByRow = new Map(selected.map(item => String(item).split(':')).filter(parts => parts.length >= 2).map(([rowId, columnId]) => [rowId, columnId]));
  return `<div class="matrix-answer-box">
    <table class="matrix-answer-table">
      <thead>
        <tr>
          <th scope="col"><span class="sr-only">Statement</span></th>
          ${columns.map(column => `<th scope="col">${escapeHTML(column.label)}</th>`).join('')}
        </tr>
      </thead>
      <tbody>
        ${rows.map(row => `<tr>
          <th scope="row">${escapeHTML(row.text)}</th>
          ${columns.map(column => {
            const checked = selectedByRow.get(row.id) === column.id;
            return `<td><label class="matrix-radio-cell">
              <input type="radio" aria-label="${escapeAttr(row.text)} — ${escapeAttr(column.label)}" name="matrix_${escapeAttr(question.id)}_${escapeAttr(row.id)}" value="${escapeAttr(column.id)}" ${checked ? 'checked' : ''} data-matrix-row="${escapeAttr(row.id)}">
            </label></td>`;
          }).join('')}
        </tr>`).join('')}
      </tbody>
    </table>
  </div>`;
}

function examQuestionGroups(questions) {
  const groups = [];
  questions.forEach((question, index) => {
    const caseId = question.options?.__caseId;
    const previous = groups.at(-1);
    if (caseId && previous?.caseId === caseId) {
      previous.end = index;
      return;
    }
    groups.push({ caseId, start: index, end: index });
  });
  return groups;
}

function examSectionAt(questions, index) {
  for (let i = index; i >= 0; i--) {
    const section = questions[i]?.options?.__sectionStart;
    if (section === 'A' || section === 'B') return section;
  }
  return questions.some(question => ['A', 'B'].includes(question.options?.__sectionStart)) ? 'A' : '';
}

function questionOptionLabel(key, options={}) {
  if (options.__optionLabelStyle !== 'roman' || !/^[A-Z]{1,2}$/.test(key)) return key;
  let number = [...key].reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 64, 0);
  let label = '';
  for (const [value, symbol] of [[500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]) {
    while (number >= value) {
      label += symbol;
      number -= value;
    }
  }
  return label;
}
