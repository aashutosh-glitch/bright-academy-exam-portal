// ===================== GRADING =====================
function gradeSubmission(exam, studentAnswers) {
  let earned = 0;
  let questionPossible = 0;
  exam.questions.forEach(q => {
    const type = String(q.type || 'single').toLowerCase();
    questionPossible += Number(q.points || 1);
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
        if (selected.has(key)) earned += perRow;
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
        const value = Number(selected.get(part.id));
        const answer = Number(part.answer);
        const tolerance = Number(part.tolerance || 0);
        if (Number.isFinite(value) && Number.isFinite(answer) && Math.abs(value - answer) <= tolerance) earned += Number(part.points || 1);
      });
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
