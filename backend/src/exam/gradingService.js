import { sha256 } from '../utils/security.js';
import { questionPoints } from '../utils/questionPoints.js';

export function gradeAttempt(exam, answers) {
  let earned = 0;
  let questionPossible = 0;
  const byQuestion = new Map(answers.map(answer => [answer.questionId, answer.selected || []]));

  for (const question of exam.questions) {
    const points = questionPoints(question);
    questionPossible += points;
    if (question.type === 'WRITTEN') continue;

    const selected = byQuestion.get(question.id) || [];

    if (question.type === 'NUMERIC') {
      const value = Number(selected[0]);
      const answer = Number(question.correctKeys[0] || question.options?.answer);
      const tolerance = Number(question.options?.tolerance || 0);
      if (Number.isFinite(value) && Number.isFinite(answer) && Math.abs(value - answer) <= tolerance) earned += question.points;
      continue;
    }

    if (question.type === 'MATRIX') {
      const correct = new Set(question.correctKeys || []);
      const selectedSet = new Set(selected);
      const rows = Array.isArray(question.options?.rows) ? question.options.rows : [];
      if (!rows.length) continue;
      const perRow = question.points / rows.length;
      for (const key of correct) {
        if (selectedSet.has(key)) earned += rows.find(row => row.id === key.split(':')[0])?.points ?? perRow;
      }
      continue;
    }

    if (question.type === 'SCENARIO') {
      const parts = Array.isArray(question.options?.parts) ? question.options.parts : [];
      const byPart = new Map(selected.map(item => {
        const [partId, ...rest] = String(item).split(':');
        return [partId, rest.join(':')];
      }));
      for (const part of parts) {
        if (part.responseType === 'WRITTEN') continue;
        if (['SINGLE', 'MULTI'].includes(part.responseType)) {
          const picked = (byPart.get(part.id) || '').split(',').sort().join(',');
          if (picked && picked === (part.correctChoices || []).slice().sort().join(',')) earned += Number(part.points || 1);
          continue;
        }
        const value = Number(byPart.get(part.id));
        const answer = Number(part.answer);
        const tolerance = Number(part.tolerance || 0);
        if (Number.isFinite(value) && Number.isFinite(answer) && Math.abs(value - answer) <= tolerance) {
          earned += Number(part.points || 1);
        }
      }
      continue;
    }

    if (question.type === 'TABLE') {
      const cells = (question.options?.__contentTables || []).flatMap(table => (table.answerCells || []).map(cell => ({ ...cell, tableId: table.id })));
      const responses = new Map(selected.map(item => {
        const [prefix, tableId, row, column, ...rest] = String(item).split(':');
        return [`${prefix}:${tableId}:${row}:${column}`, rest.join(':')];
      }));
      const possibleWeight = cells.reduce((sum, cell) => sum + Number(cell.weight ?? 1), 0);
      if (!possibleWeight) continue;
      const earnedWeight = cells.reduce((sum, cell) => {
        if (Number(cell.weight) === 0) return sum;
        const value = responses.get(`tc:${cell.tableId}:${cell.row}:${cell.column}`);
        if (value === undefined) return sum;
        const correct = cell.type === 'number'
          ? Number.isFinite(Number(value)) && Math.abs(Number(value) - Number(cell.answer)) <= Number(cell.tolerance || 0)
          : value === cell.answer;
        return sum + (correct ? Number(cell.weight ?? 1) : 0);
      }, 0);
      earned += points * earnedWeight / possibleWeight;
      continue;
    }

    const student = selected.slice().sort().join(',');
    const correct = question.correctKeys.slice().sort().join(',');
    if (student === correct) earned += question.points;
  }

  const possible = Number(exam.totalMarks || questionPossible || 100);
  return possible ? Number(Math.min(100, (earned / possible) * 100).toFixed(2)) : 0;
}

export function createSubmissionHash({ attempt, answers, score }) {
  return sha256(JSON.stringify({
    attemptId: attempt.id,
    examId: attempt.examId,
    userId: attempt.userId,
    answers: answers.map(answer => ({
      questionId: answer.questionId,
      selected: answer.selected
    })),
    score,
    submittedAt: attempt.submittedAt?.toISOString(),
    violationCount: attempt.violationCount
  }));
}
