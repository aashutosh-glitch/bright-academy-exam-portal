export function studentQuestionShape(question) {
  const source = question.options || {};
  const options = {};

  if (['SINGLE', 'MULTI', 'TRUE_FALSE'].includes(question.type)) {
    for (const [key, value] of Object.entries(source)) {
      if (!key.startsWith('__') && !['answer', 'tolerance', 'correctAnswer', 'correctKeys'].includes(key)) options[key] = value;
    }
  } else if (question.type === 'MATRIX') {
    options.rows = (Array.isArray(source.rows) ? source.rows : []).map(({ id, text }) => ({ id, text }));
    options.columns = (Array.isArray(source.columns) ? source.columns : []).map(({ id, label }) => ({ id, label }));
  } else if (question.type === 'SCENARIO') {
    options.parts = (Array.isArray(source.parts) ? source.parts : []).map(({ id, prompt, responseType, points }) => ({ id, prompt, responseType, points }));
  }

  if (Array.isArray(source.__contentTables)) {
    options.__contentTables = source.__contentTables.map(table => ({
      id: table.id,
      caption: table.caption,
      columns: table.columns,
      rows: table.rows,
      rowStyles: table.rowStyles,
      cellStyles: table.cellStyles,
      answerCells: (Array.isArray(table.answerCells) ? table.answerCells : []).map(({ row, column, type, choices }) => ({
        row,
        column,
        type,
        ...(Array.isArray(choices) ? { choices } : {})
      }))
    }));
  }

  return {
    id: question.id,
    type: question.type,
    text: question.text,
    options,
    points: question.points,
    sortOrder: question.sortOrder,
    imageData: question.imageData
  };
}
