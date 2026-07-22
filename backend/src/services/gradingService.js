import { sha256 } from '../utils/security.js';

export function gradeAttempt(exam, answers) {
  let earned = 0;
  let possible = 0;
  const byQuestion = new Map(answers.map(answer => [answer.questionId, answer.selected.slice().sort().join(',')]));

  for (const question of exam.questions) {
    possible += question.points;
    if (question.type === 'WRITTEN') continue;

    const selected = byQuestion.get(question.id) || '';
    const correct = question.correctKeys.slice().sort().join(',');
    if (selected === correct) earned += question.points;
  }

  return possible ? Number(((earned / possible) * 100).toFixed(2)) : 0;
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
