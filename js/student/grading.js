// ===================== GRADING =====================
function gradeSubmission(exam, studentAnswers) {
  let earned = 0;
  let questionPossible = 0;
  exam.questions.forEach(q => {
    const type = String(q.type || 'single').toLowerCase();
    const tableCells = type === 'table' ? (q.options?.__contentTables || []).flatMap(table => (table.answerCells || []).map(cell => ({ ...cell, tableId: table.id }))) : [];
    const points = tableCells.length
      ? Number(tableCells.reduce((sum, cell) => sum + Number(cell.weight ?? 1), 0).toFixed(2))
      : Number(q.points || 1);
    questionPossible += points;
    if (type === 'written') return;
    const ans = studentAnswers[q.id];

    if (type === 'numeric') {
      const value = Number(ans);
      const answer = Number(q.correctKeys?.[0] || q.options?.answer);
      const tolerance = Number(q.options?.tolerance || 0);
      if (Number.isFinite(value) && Number.isFinite(answer) && Math.abs(value - answer) <= tolerance) earned += Number(q.points || 1);
      return;
    }

    if (type === 'matrix') {
      const rows = Array.isArray(q.options?.rows) ? q.options.rows : [];
      const selected = new Set(Array.isArray(ans) ? ans : []);
      const perRow = rows.length ? Number(q.points || 1) / rows.length : 0;
      (q.correctKeys || []).forEach(key => {
        if (selected.has(key)) earned += rows.find(row => row.id === key.split(':')[0])?.points ?? perRow;
      });
      return;
    }

    if (type === 'scenario') {
      const selected = new Map((Array.isArray(ans) ? ans : []).map(item => {
        const [partId, ...rest] = String(item).split(':');
        return [partId, rest.join(':')];
      }));
      (q.options?.parts || []).forEach(part => {
        if (String(part.responseType || 'NUMERIC').toUpperCase() === 'WRITTEN') return;
        if (['SINGLE', 'MULTI'].includes(part.responseType)) {
          const picked = (selected.get(part.id) || '').split(',').sort().join(',');
          if (picked && picked === (part.correctChoices || []).slice().sort().join(',')) earned += Number(part.points || 1);
          return;
        }
        const value = Number(selected.get(part.id));
        const answer = Number(part.answer);
        const tolerance = Number(part.tolerance || 0);
        if (Number.isFinite(value) && Number.isFinite(answer) && Math.abs(value - answer) <= tolerance) earned += Number(part.points || 1);
      });
      return;
    }

    if (type === 'table') {
      const responses = new Map((Array.isArray(ans) ? ans : []).map(item => {
        const [prefix, tableId, row, column, ...rest] = String(item).split(':');
        return [`${prefix}:${tableId}:${row}:${column}`, rest.join(':')];
      }));
      const possibleWeight = tableCells.reduce((sum, cell) => sum + Number(cell.weight ?? 1), 0);
      if (!possibleWeight) return;
      const earnedWeight = tableCells.reduce((sum, cell) => {
        const response = responses.get(`tc:${cell.tableId}:${cell.row}:${cell.column}`);
        if (response === undefined) return sum;
        const correct = cell.type === 'number'
          ? Number.isFinite(Number(response)) && Math.abs(Number(response) - Number(cell.answer)) <= Number(cell.tolerance || 0)
          : response === cell.answer;
        return sum + (correct ? Number(cell.weight ?? 1) : 0);
      }, 0);
      earned += points * earnedWeight / possibleWeight;
      return;
    }

    const correctKeys = (q.correctKeys || []).slice().sort().join(',');
    const studentKeys = type === 'multi'
      ? (ans || []).slice().sort().join(',')
      : (ans || '');
    if (studentKeys === correctKeys) earned += Number(q.points || 1);
  });
  const possible = Number(exam.totalMarks || questionPossible || 100);
  return possible ? parseFloat(Math.min(100, (earned / possible) * 100).toFixed(2)) : 0;
}

function examTotalMarks(exam) {
  return Number(exam?.totalMarks || 100);
}

function examPassPercent(exam) {
  const total = examTotalMarks(exam);
  const pass = Number(exam?.passMarks || 40);
  return total ? (pass / total) * 100 : 40;
}

function earnedMarksFromPercent(score, exam) {
  return Number(((Number(score || 0) / 100) * examTotalMarks(exam)).toFixed(1));
}

function formatExamScore(score, exam) {
  return `${earnedMarksFromPercent(score, exam)}/${examTotalMarks(exam)} (${Number(score || 0).toFixed(1)}%)`;
}
