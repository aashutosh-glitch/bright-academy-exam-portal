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
  if (normalized === 'table') return { label:'Table', badgeClass:'badge-green' };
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
  if (type === 'table') {
    const answers = questionContentTables(question).reduce((sum, table) => sum + table.answerCells.length, 0);
    return `${answers} answer cell${answers !== 1 ? 's' : ''}${tableNote}`;
  }
  const answerOptions = Object.entries(answerOptionEntries(options)).map(([k,v])=>`${questionOptionLabel(k, options)}: ${v}`).join(' · ');
  return `${answerOptions}${tableNote}`;
}

function correctAnswerSummary(question) {
  const type = normalizeQuestionType(question.type);
  if (type === 'written') return 'Manual review';
  if (type === 'numeric') return question.correctKeys?.[0] || question.options?.answer || '—';
  if (type === 'matrix') return `${(question.correctKeys || []).length} row answer${(question.correctKeys || []).length!==1?'s':''}`;
  if (type === 'scenario') return 'Per part';
  if (type === 'table') return 'Per answer cell';
  return (question.correctKeys || []).map(key => questionOptionLabel(key, question.options)).join(', ');
}

function matrixRows(options={}) {
  const rows = Array.isArray(options.rows) ? options.rows : [];
  return rows.length ? rows : [
    { id: 'r1', text: '' }
  ];
}

function matrixColumns(options={}) {
  const columns = Array.isArray(options.columns) ? options.columns : [];
  return columns.length ? columns : [
    { id: 'c1', label: 'Yes' },
    { id: 'c2', label: 'No' }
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
      reference: table.reference ?? (Object.hasOwn(source, '__caseTitle') && !table.answerCells?.length),
      caption: String(table.caption || ''),
      followUpText: String(table.followUpText || ''),
      columns: Array.isArray(table.columns) && table.columns.length ? table.columns.map(column => String(column || '')) : ['Particulars', 'Amount'],
      rows: Array.isArray(table.rows) && table.rows.length
        ? table.rows.map(row => Array.isArray(row) ? row.map(cell => String(cell || '')) : [])
        : [['', '']],
      answerCells: Array.isArray(table.answerCells) ? table.answerCells.map(cell => ({
        row: Number(cell.row),
        column: Number(cell.column),
        type: String(cell.type || ''),
        choices: Array.isArray(cell.choices) ? cell.choices.map(String) : [],
        answer: String(cell.answer ?? ''),
        tolerance: Number(cell.tolerance || 0),
        weight: Number(cell.weight || 1)
      })) : [],
      rowStyles: Array.isArray(table.rowStyles) ? table.rowStyles.map(String) : [],
      cellStyles: Array.isArray(table.cellStyles) ? table.cellStyles.map(cell => ({
        row: Number(cell.row),
        column: Number(cell.column),
        bold: Boolean(cell.bold),
        indent: Boolean(cell.indent)
      })) : []
    }))
    .filter(table => table.columns.length && table.rows.length);
}

function attachContentTables(options={}, tables=[], imageFollowUpText='') {
  return {
    ...answerOptionEntries(options),
    ...(options.__optionLabelStyle === 'roman' ? { __optionLabelStyle: 'roman' } : {}),
    ...(tables.length ? { __contentTables: tables } : {}),
    ...(imageFollowUpText ? { __imageFollowUpText: imageFollowUpText } : {})
  };
}

