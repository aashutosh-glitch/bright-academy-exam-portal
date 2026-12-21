import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { awaitingMarking, gradeAttempt } from '../src/services/gradingService.js';

function portal(save) {
  const elements = new Map();
  const timers = new Map();
  let persisted = {};
  const grades = [];
  const messages = [];
  const state = {
    answers: { q: 'A' }, activeExam: { id: 'exam', totalMarks: 1, questions: [{ id: 'q', type: 'SINGLE', correctKeys: ['B'], points: 1 }] },
    activeAttempt: { id: 'attempt', serverEndAt: Date.now() + 60000 },
    timerInterval: null, autoSaveInterval: null, saveDebounceTimer: null,
    setInterval(fn, ms) { timers.set(ms, fn); return ms; }, clearInterval(id) { timers.delete(id); }, clearTimeout() {},
    session: { userId: 'student' }, violations: 0, stopProctor() {}, initProctor() { state.proctorRestarts++; }, proctorRestarts: 0,
    getSharedData: () => ({ submissions: {} }), saveSharedData() {}, renderDashboardStats() {},
    showToast(message) { messages.push(message); },
    document: { getElementById(id) {
      if (!elements.has(id)) elements.set(id, { style: {}, classList: { remove() {}, add() {} } });
      return elements.get(id);
    } },
    window: { BrightAPI: {
      async saveAttemptAnswers(id, answers) {
        await save(answers.q);
        persisted = answers;
        return { ok: true, savedAt: new Date().toISOString() };
      },
      async submitAttempt() {
        const score = gradeAttempt(state.activeExam, [{ questionId: 'q', selected: [persisted.q] }]);
        grades.push(score);
        return { attempt: { answers: persisted, score } };
      }
    } }
  };
  for (const file of ['timer-autosave', 'submission']) {
    runInNewContext(readFileSync(new URL(`../../js/student/${file}.js`, import.meta.url), 'utf8'), state);
  }
  return { state, grades, timers, messages, elements };
}

test('submit waits for A, saves the newer B, and grades exactly once', async () => {
  let release;
  const writes = [];
  const { state, grades, elements } = portal(async answer => {
    writes.push(answer);
    if (answer === 'A') await new Promise(resolve => { release = resolve; });
  });
  const saving = state.saveAnswersToBackend();
  state.answers.q = 'B';
  const submit = state.finalSubmit();
  await state.finalSubmit();
  assert.equal(elements.get('confirmSubmission').disabled, true);
  assert.deepEqual(grades, []);
  release();
  await Promise.all([saving, submit]);
  assert.deepEqual(writes, ['A', 'B']);
  assert.deepEqual(grades, [100]);
});

test('failed final save preserves B, resumes countdown, autosave and proctoring, and allows retry', async () => {
  let writes = 0;
  const { state, grades, elements, timers, messages } = portal(async () => {
    if (++writes === 1) throw Error('offline');
  });
  state.answers.q = 'B';
  await state.finalSubmit();
  assert.equal(state.answers.q, 'B');
  assert.equal(elements.get('examModal').inert, false);
  assert.equal(elements.get('confirmSubmission').disabled, false);
  assert.deepEqual(grades, []);
  assert.ok(timers.has(1000) && timers.has(30000));
  assert.equal(state.proctorRestarts, 1);
  assert.match(messages.at(-1), /retry/i);
  await state.finalSubmit();
  assert.deepEqual(grades, [100]);
});

test('fill-in tables grade fractional marks independently and ignore working cells', () => {
  const exam = { totalMarks: 2, questions: [{ id: 'schedule', type: 'TABLE', points: 2, options: {
    __contentTables: [{ id: 'assets', answerCells: [
      { row: 0, column: 1, type: 'number', answer: '400', weight: 1.5 },
      { row: 0, column: 2, type: 'number', answer: '100', weight: 0.5 },
      { row: 1, column: 1, type: 'number', answer: '', weight: 0 }
    ] }]
  } }] };
  assert.equal(gradeAttempt(exam, [{ questionId: 'schedule', selected: [
    'tc:assets:0:1:400', 'tc:assets:0:2:0', 'tc:assets:1:1:327'
  ] }]), 75);
});

test('grouped choices earn marks independently and multi-answer groups require the full key', () => {
  const exam = { totalMarks: 3, questions: [{ id: 'task', type: 'SCENARIO', points: 3, options: { parts: [
    { id: 'a', responseType: 'SINGLE', correctChoices: ['1'], points: 1 },
    { id: 'b', responseType: 'MULTI', correctChoices: ['0', '2'], points: 2 }
  ] } }] };
  assert.equal(gradeAttempt(exam, [{ questionId: 'task', selected: ['a:1', 'b:0'] }]), 33.33);
  assert.equal(gradeAttempt(exam, [{ questionId: 'task', selected: ['a:1', 'b:2,0'] }]), 100);
});

test('scores use the sum of question marks, not the paper total marks setting', () => {
  // Questions carry 20 marks but the paper says 100: a full-marks student must still get 100%.
  const exam = { totalMarks: 100, questions: [{ id: 'q', type: 'SINGLE', correctKeys: ['A'], points: 20 }] };
  assert.equal(gradeAttempt(exam, [{ questionId: 'q', selected: ['A'] }]), 100);
});

test('teacher marks on written answers count, capped at the question marks', () => {
  const exam = { totalMarks: 10, questions: [
    { id: 'mcq', type: 'SINGLE', correctKeys: ['A'], points: 2 },
    { id: 'essay', type: 'WRITTEN', correctKeys: [], points: 8 }
  ] };
  const answers = marks => [
    { questionId: 'mcq', selected: ['A'] },
    { questionId: 'essay', selected: ['My answer'], marksAwarded: marks }
  ];
  assert.equal(gradeAttempt(exam, answers(null)), 20);
  assert.equal(gradeAttempt(exam, answers(6)), 80);
  assert.equal(gradeAttempt(exam, answers(99)), 100);
  assert.equal(awaitingMarking(exam.questions, answers(null)), true);
  assert.equal(awaitingMarking(exam.questions, answers(0)), false);
  assert.equal(awaitingMarking(exam.questions, [{ questionId: 'essay', selected: ['  '] }]), false);
});
