const examState = {
  exam: null,
  attempt: null,
  questionIndex: 0,
  scenarioGroupIndex: 0,
  answers: {},
  violations: 0,
  flagged: new Set(),
  remainingMs: null,
  clock: null,
  submitting: false,
  renderedCase: null
};

function countAnswered(answers) {
  return Object.values(answers).filter(answer => Array.isArray(answer) ? answer.length > 0 : Boolean(answer)).length;
}

function toggleChoice(selected, value) {
  return selected.includes(value) ? selected.filter(choice => choice !== value) : [...selected, value];
}

function scenarioChoiceSelection(answers, partId, value, multiple) {
  if (!multiple) return [value];
  const prefix = `${partId}:`;
  const prior = (Array.isArray(answers) ? answers : []).find(answer => String(answer).startsWith(prefix));
  const values = prior ? String(prior).slice(prefix.length).split(',').filter(Boolean) : [];
  return toggleChoice(values, value).sort((a, b) => Number(a) - Number(b));
}
