import { sha256 } from '../utils/security.js';
import { questionPoints } from '../utils/questionPoints.js';

// Marks one question earns; null for a written answer that has text but no teacher mark yet.
function questionEarned(question, answer) {
  const points = questionPoints(question);
  const selected = answer?.selected || [];

  if (question.type === 'WRITTEN') {
    const awarded = answer?.marksAwarded;
    if (awarded !== null && awarded !== undefined) return Math.min(points, Math.max(0, Number(awarded) || 0));
    return selected.some(text => String(text).trim()) ? null : 0;
  }

  if (question.type === 'NUMERIC') {
    const value = Number(selected[0]);
    const correct = Number(question.correctKeys[0] || question.options?.answer);
    const tolerance = Number(question.options?.tolerance || 0);
    return Number.isFinite(value) && Number.isFinite(correct) && Math.abs(value - correct) <= tolerance ? question.points : 0;
  }

  if (question.type === 'MATRIX') {
    const selectedSet = new Set(selected);
    const rows = Array.isArray(question.options?.rows) ? question.options.rows : [];
    if (!rows.length) return 0;
    const perRow = question.points / rows.length;
    return [...new Set(question.correctKeys || [])].filter(key => selectedSet.has(key)).length * perRow;
  }

  if (question.type === 'SCENARIO') {
    const parts = Array.isArray(question.options?.parts) ? question.options.parts : [];
    const byPart = new Map(selected.map(item => {
      const [partId, ...rest] = String(item).split(':');
      return [partId, rest.join(':')];
    }));
    let earned = 0;
    for (const part of parts) {
      if (part.responseType === 'WRITTEN') continue;
      if (['SINGLE', 'MULTI'].includes(part.responseType)) {
        const picked = (byPart.get(part.id) || '').split(',').sort().join(',');
        if (picked && picked === (part.correctChoices || []).slice().sort().join(',')) earned += Number(part.points || 1);
        continue;
      }
      const value = Number(byPart.get(part.id));
      const correct = Number(part.answer);
      const tolerance = Number(part.tolerance || 0);
      if (Number.isFinite(value) && Number.isFinite(correct) && Math.abs(value - correct) <= tolerance) {
        earned += Number(part.points || 1);
      }
    }
    return earned;
  }

  if (question.type === 'TABLE') {
    const cells = (question.options?.__contentTables || []).flatMap(table => (table.answerCells || []).map(cell => ({ ...cell, tableId: table.id })));
    const responses = new Map(selected.map(item => {
      const [prefix, tableId, row, column, ...rest] = String(item).split(':');
      return [`${prefix}:${tableId}:${row}:${column}`, rest.join(':')];
    }));
    const possibleWeight = cells.reduce((sum, cell) => sum + Number(cell.weight ?? 1), 0);
    if (!possibleWeight) return 0;
    const earnedWeight = cells.reduce((sum, cell) => {
      if (Number(cell.weight) === 0) return sum;
      const value = responses.get(`tc:${cell.tableId}:${cell.row}:${cell.column}`);
      if (value === undefined) return sum;
      const correct = cell.type === 'number'
        ? Number.isFinite(Number(value)) && Math.abs(Number(value) - Number(cell.answer)) <= Number(cell.tolerance || 0)
        : value === cell.answer;
      return sum + (correct ? Number(cell.weight ?? 1) : 0);
    }, 0);
    return points * earnedWeight / possibleWeight;
  }

  return selected.slice().sort().join(',') === question.correctKeys.slice().sort().join(',') ? question.points : 0;
}

export function gradeAttempt(exam, answers) {
  const byQuestion = new Map(answers.map(answer => [answer.questionId, answer]));
  let earned = 0;
  let questionPossible = 0;
  for (const question of exam.questions) {
    questionPossible += questionPoints(question);
    earned += questionEarned(question, byQuestion.get(question.id)) ?? 0;
  }
  // Score against the marks the questions really carry; totalMarks only rescales the displayed marks.
  return questionPossible ? Number(Math.min(100, (earned / questionPossible) * 100).toFixed(2)) : 0;
}

// Question numbers (as the student saw them: one number per case study) that did not get full marks.
// Unanswered counts as wrong; a written answer still awaiting marking is left out. Questions must be in sortOrder.
export function missedQuestionNumbers(questions, answers) {
  const byQuestion = new Map(answers.map(answer => [answer.questionId, answer]));
  const missed = new Set();
  let number = 0;
  let previousCase = null;
  for (const question of questions) {
    const caseId = question.options?.__caseId || null;
    if (!caseId || caseId !== previousCase) number += 1;
    previousCase = caseId;
    const earned = questionEarned(question, byQuestion.get(question.id));
    if (earned !== null && earned < questionPoints(question) - 1e-9) missed.add(number);
  }
  return [...missed];
}

// True while any written answer the student actually wrote has no teacher mark yet.
export function awaitingMarking(questions, answers) {
  const written = new Set(questions.filter(question => question.type === 'WRITTEN').map(question => question.id));
  return answers.some(answer => written.has(answer.questionId)
    && (answer.selected || []).some(text => String(text).trim())
    && (answer.marksAwarded === null || answer.marksAwarded === undefined));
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
