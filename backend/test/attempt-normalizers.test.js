import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const api = {};
for (const file of ['payloads', 'attempt-normalizers']) {
  runInNewContext(readFileSync(new URL(`../../js/api/${file}.js`, import.meta.url), 'utf8'), api);
}

test('student and staff attempt summaries retain counts without marking questions as loaded', () => {
  for (const normalize of [api.normalizeAttempt, api.normalizeStaffAttempt]) {
    const summary = normalize({ exam: { questionCount: 300 } }).exam;
    assert.equal(summary.questionCount, 300);
    assert.equal(summary.questionsLoaded, false);
    assert.equal(summary.questions, undefined);

    const detail = normalize({ exam: { questions: [{ id: 'first' }] } }).exam;
    assert.equal(detail.questionsLoaded, true);
    assert.equal(detail.questionCount, 1);
    assert.equal(detail.questions[0].id, 'first');
  }
});
