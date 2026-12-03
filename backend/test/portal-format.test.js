import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const portal = {};
runInNewContext(readFileSync(new URL('../../js/shared/portal-format.js', import.meta.url), 'utf8'), portal);

test('portal formatting preserves zero, escapes text and hides question metadata', () => {
  assert.equal(portal.escapeAttr(0), '0');
  assert.equal(portal.escapeHTML(null), '');
  assert.equal(portal.formatQuestionText('**2 < 3**\nNext'), '<strong>2 &lt; 3</strong><br>Next');
  assert.deepEqual(Object.keys(portal.answerOptionEntries({ A: 'Yes', __contentTables: [] })), ['A']);
});
