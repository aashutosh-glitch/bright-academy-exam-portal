import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

function browserScripts(...paths) {
  const context = createContext({});
  for (const path of ['js/shared/portal-format.js', ...paths]) {
    runInContext(readFileSync(new URL('../../' + path, import.meta.url), 'utf8'), context);
  }
  return context;
}

test('exam option labels and keys are rendered as data', () => {
  const ctx = browserScripts('js/student/exam/runner.js');
  const html = ctx.questionOptionHTML('A & "B"', 'Net sales < costs', false, 'single');
  assert.match(html, /data-option-key="A &amp; &quot;B&quot;"/);
  assert.match(html, /Net sales &lt; costs/);
  assert.doesNotMatch(html, /onclick=/);
});

test('matrix and scenario identifiers stay in HTML data attributes', () => {
  const ctx = browserScripts('js/student/exam/runner.js');
  const matrix = ctx.matrixQuestionHTML({ id: 'q', options: { rows: [{ id: 'r"', text: 'Row' }], columns: [{ id: "c'", label: 'Column' }] } });
  assert.match(matrix, /data-matrix-row="r&quot;"/);
  assert.match(matrix, /value="c&#39;"/);
  assert.doesNotMatch(matrix, /onchange=/);
  const scenario = ctx.scenarioQuestionHTML({ id: 'q', options: { parts: [{ id: 'p"', prompt: 'Part', responseType: 'WRITTEN' }] } });
  assert.match(scenario, /data-scenario-part="p&quot;"/);
  assert.doesNotMatch(scenario, /oninput=/);
});

test('registry logout keeps the displayed name out of the button handler', async () => {
  const ctx = browserScripts('js/admin/users/registry.js');
  let loggedOut;
  const button = { dataset: { logoutUser: 'student' } };
  const tbody = { innerHTML: '', querySelectorAll: () => [button] };
  Object.assign(ctx, {
    document: { getElementById: id => id === 'studentRows' ? tbody : null },
    window: { BrightAPI: { listUsers: async () => ({
      users: [{ id: 'student', name: "Anne O'Neil", status: 'ACTIVE' }]
    }) } },
    session: { id: 'staff' }, studentSearch: '',
    syncStudentSections() {}, renderRegistrySummary() {}, userAvatarCell: () => '',
    userProfileSummary: () => ({}), forceLogout: id => { loggedOut = id; }
  });
  await ctx.renderStudents();
  assert.match(tbody.innerHTML, /Anne O&#39;Neil/);
  assert.match(tbody.innerHTML, /data-logout-user="student"/);
  assert.doesNotMatch(tbody.innerHTML, /onclick="forceLogout/);
  button.onclick();
  assert.equal(loggedOut, 'student');
});
