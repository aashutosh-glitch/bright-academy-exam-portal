const examClickActions = {
  previous: prevQuestion,
  next: nextQuestion,
  flag: toggleCurrentQuestionFlag,
  navigator: openQuestionNavigator,
  'back-to-prompt': () => document.getElementById('questionText')?.scrollIntoView({ block: 'start' }),
  'case-task': control => {
    jumpToQuestion(Number(control.dataset.questionIndex));
    document.querySelector('#examCaseTasks [aria-current="step"]')?.focus({ preventScroll: true });
  },
  'navigator-question': control => jumpFromNavigator(Number(control.dataset.questionIndex))
};

function handleExamClick(event) {
  const control = event.target.closest('[data-action]');
  if (!control || !examState.exam) return;
  if (control.dataset.action === 'choice') {
    const question = examState.exam.questions[examState.questionIndex];
    selectAnswer(question.id, control.dataset.optionKey, normalizeStudentQuestionType(question.type));
    return;
  }
  examClickActions[control.dataset.action]?.(control);
}

function handleExamAnswerInput(event) {
  const input = event.target.closest('[data-action]');
  const question = examState.exam?.questions[examState.questionIndex];
  if (!input || !question) return;
  const { action, tableId, row, column, matrixRow, scenarioPart } = input.dataset;
  if (action === 'table-answer' && event.type === (input.tagName === 'SELECT' ? 'change' : 'input')) {
    writeTableCellAnswer(question.id, tableId, row, column, input.value);
  } else if (action === 'write-answer' && event.type === 'input') {
    writeAnswer(question.id, input.value);
  } else if (action === 'scenario-value' && event.type === 'input') {
    writeScenarioAnswer(question.id, scenarioPart, input.value);
  } else if (action === 'matrix-answer' && event.type === 'change') {
    selectMatrixAnswer(question.id, matrixRow, input.value);
  } else if (action === 'scenario-choice' && event.type === 'change') {
    const group = input.closest('[data-scenario-choice-group]');
    const partId = group.dataset.scenarioChoiceGroup;
    const selected = scenarioChoiceSelection(examState.answers[question.id], partId, input.value, input.type === 'checkbox');
    writeScenarioAnswer(question.id, partId, selected.join(','));
    group.querySelectorAll('[data-action="scenario-choice"]').forEach(choice => {
      const isSelected = selected.includes(choice.value);
      choice.checked = isSelected;
      choice.closest('label').classList.toggle('selected', isSelected);
    });
  }
}

function handleExamChoiceKey(event) {
  if (!['Enter', ' '].includes(event.key)) return;
  const choice = event.target.closest('[data-action="choice"]');
  if (!choice) return;
  event.preventDefault();
  const options = choice.parentElement;
  const index = Array.from(options.children).indexOf(choice);
  handleExamClick(event);
  options.children[index]?.focus();
}

const examControls = document.getElementById('examModal');
examControls.addEventListener('click', handleExamClick);
examControls.addEventListener('keydown', handleExamChoiceKey);
examControls.addEventListener('input', handleExamAnswerInput);
examControls.addEventListener('change', handleExamAnswerInput);
document.getElementById('questionNavigatorModal').addEventListener('click', handleExamClick);
