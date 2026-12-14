import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('idle autosave skips acknowledged answers and retries failed edits', async () => {
  let tick;
  let writes = 0;
  let heartbeats = 0;
  const state = {
    examState: { answers: { q: ['A'] }, attempt: { id: 'one' } },
    clearInterval() {}, renderAnswerSaveTime() {},
    setInterval(callback) { tick = callback; },
    updateProctorSession() { heartbeats++; },
    showToast() {}, document: { getElementById: () => ({}) },
    window: { BrightAPI: { async saveAttemptAnswers() {
      if (++writes === 2) throw Error('offline');
      return { ok: true, savedAt: new Date().toISOString() };
    } } }
  };
  runInNewContext(readFileSync(new URL('../../js/student/exam/persistence.js', import.meta.url), 'utf8'), state);
  state.startAutoSave();
  await state.saveAnswersToBackend();
  for (let i = 0; i < 120; i++) tick();
  assert.equal(writes, 1);
  assert.equal(heartbeats, 120);
  state.examState.answers.q = ['B'];
  await state.saveAnswersToBackend();
  tick();
  await new Promise(resolve => setImmediate(resolve));
  tick();
  assert.equal(writes, 3);
});
