import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { gradeAttempt } from '../src/exam/gradingService.js';

function portal(save) {
  const elements = new Map();
  const timers = new Map();
  let persisted = {};
  const grades = [];
  const messages = [];
  const state = {
    examState: { answers: { q: 'A' }, exam: { id: 'exam', totalMarks: 1, questions: [{ id: 'q', type: 'SINGLE', correctKeys: ['B'], points: 1 }] },
      attempt: { id: 'attempt', serverEndAt: Date.now() + 60000 }, submitting: false, violations: 0
    },
    setInterval(fn, ms) { timers.set(ms, fn); return ms; }, clearInterval(id) { timers.delete(id); }, clearTimeout() {},
    session: { userId: 'student' }, violations: 0, stopProctor() {}, initProctor() { state.proctorRestarts++; }, proctorRestarts: 0,
    getSharedData: () => ({ submissions: {} }), saveSharedData() {}, renderDashboardStats() {},
    showToast(message) { messages.push(message); },
    document: { getElementById(id) {
      if (!elements.has(id)) elements.set(id, { style: {}, classList: { remove() {}, add() {}, toggle() {} } });
      return elements.get(id);
    } },
    window: { BrightAPI: {
      async saveAttemptAnswers(id, answers) {
        await save(answers.q);
        persisted = answers;
        return { ok: true, savedAt: new Date().toISOString() };
      },
      async submitAttempt() {
        const score = gradeAttempt(state.examState.exam, [{ questionId: 'q', selected: [persisted.q] }]);
        grades.push(score);
        return { attempt: { answers: persisted, score } };
      }
    } }
  };
  for (const file of ['exam/timer', 'exam/runner', 'exam/persistence', 'exam/submission']) {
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
  state.examState.answers.q = 'B';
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
  state.examState.answers.q = 'B';
  await state.finalSubmit();
  assert.equal(state.examState.answers.q, 'B');
  assert.equal(elements.get('examModal').inert, false);
  assert.equal(elements.get('confirmSubmission').disabled, false);
  assert.deepEqual(grades, []);
  assert.ok(timers.has(1000) && timers.has(30000));
  assert.equal(state.proctorRestarts, 1);
  assert.match(messages.at(-1), /retry/i);
  await state.finalSubmit();
  assert.deepEqual(grades, [100]);
});

test('enrollment revocation stops exam activity and blocks submission retries', async () => {
  const revoked = Object.assign(new Error('Access revoked'), { status: 403, data: { error: { code: 'ENROLLMENT_REVOKED' } } });
  let writes = 0;
  const { state, timers, grades, messages } = portal(async () => { writes++; throw revoked; });
  state.proctorEventQueue = [{ attemptId: 'attempt' }, { attemptId: 'other' }];
  state.proctorEventFlushTimer = null;
  state.renderDashExams = state.renderUpcoming = state.renderResultsPage = () => {};
  state.startTimer();
  state.startAutoSave();
  assert.equal(timers.size, 2);
  await state.finalSubmit();
  assert.equal(state.examState.attempt, null);
  assert.equal(timers.size, 0);
  assert.equal(state.proctorRestarts, 0);
  assert.deepEqual(state.proctorEventQueue.map(event => event.attemptId), ['other']);
  await state.saveAnswersToBackend();
  assert.equal(writes, 1);
  assert.equal(grades.length, 0);
  assert.match(messages.at(-1), /revoked/);
});

test('transient save and submit failures retry the same attempt without reopening the form', async () => {
  let writes = 0;
  let submits = 0;
  const { state, grades, elements } = portal(async () => {
    if (++writes === 1) throw new TypeError('Connection dropped');
  });
  state.setTimeout = callback => queueMicrotask(callback);
  state.examState.answers.q = 'B';
  const submit = state.window.BrightAPI.submitAttempt;
  state.window.BrightAPI.submitAttempt = async id => {
    assert.equal(id, 'attempt');
    assert.equal(elements.get('confirmSubmission').disabled, true);
    if (++submits === 1) throw Object.assign(new Error('Gateway unavailable'), { status: 503 });
    return submit();
  };
  await state.finalSubmit();
  assert.equal(writes, 2);
  assert.equal(submits, 2);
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

test('classification grids award each correct statement its assigned marks', () => {
  const rows = [{ id: 'a', points: 0.5 }, { id: 'b', points: 1.5 }];
  const question = { id: 'grid', type: 'MATRIX', points: 2,
    correctKeys: ['a:yes', 'b:no'], options: { rows } };
  const exam = { totalMarks: 2, questions: [question] };
  assert.equal(gradeAttempt(exam, [{ questionId: 'grid', selected: ['a:yes', 'b:yes'] }]), 25);
  assert.equal(gradeAttempt(exam, [{ questionId: 'grid', selected: ['b:no'] }]), 75);
  question.options.rows = rows.map(({ id }) => ({ id }));
  assert.equal(gradeAttempt(exam, [{ questionId: 'grid', selected: ['b:no'] }]), 50);
});
