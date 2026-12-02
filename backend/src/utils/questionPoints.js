export function questionPoints(question) {
  const fallback = Number(question.points || 1);
  if (String(question.type).toUpperCase() !== 'TABLE') return fallback;
  const cells = (question.options?.__contentTables || []).flatMap(table => table.answerCells || []);
  return cells.length ? Number(cells.reduce((sum, cell) => sum + Number(cell.weight || 1), 0).toFixed(2)) : fallback;
}
