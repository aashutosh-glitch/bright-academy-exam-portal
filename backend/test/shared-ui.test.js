import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

function read(relativePath) {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

function element(tag = 'div') {
  return {
    tag,
    className: '',
    textContent: '',
    children: [],
    appendChild(child) { this.children.push(child); return child; },
    remove() { this.removed = true; }
  };
}

function loadSharedUi(host) {
  const appendedToBody = [];
  const timers = [];
  const context = {
    document: {
      querySelector: selector => (selector === '.toast-area' ? host : null),
      createElement: tag => element(tag),
      body: { appendChild: node => appendedToBody.push(node) }
    },
    setTimeout: (callback, delay) => { timers.push({ callback, delay }); return timers.length; }
  };
  runInNewContext(read('../../js/shared/ui.js'), context);
  return { context, appendedToBody, timers };
}

test('a toast creates the missing host once and dismisses after the given delay', () => {
  const { context, appendedToBody, timers } = loadSharedUi(null);
  context.showPortalToast('Saved', 'error', 4000);

  const host = appendedToBody[0];
  assert.equal(host.className, 'toast-area');

  const [toast] = host.children;
  assert.equal(toast.className, 'toast error');
  assert.equal(toast.textContent, 'Saved');
  assert.equal(timers[0].delay, 4000);

  timers[0].callback();
  assert.equal(toast.removed, true);
});

test('an existing toast host is reused and the type falls back to success', () => {
  const host = element();
  const { context, appendedToBody } = loadSharedUi(host);
  context.showPortalToast('Done', undefined, 3500);

  assert.equal(appendedToBody.length, 0);
  assert.equal(host.children.length, 1);
  assert.equal(host.children[0].className, 'toast success');
});

test('each portal keeps its own dismissal delay without duplicating the toast body', () => {
  const cases = [
    ['../../js/admin/ui.js', 4000],
    ['../../js/student/ui.js', 4000],
    ['../../js/login/ui.js', 3500]
  ];

  for (const [path, expectedDelay] of cases) {
    const calls = [];
    const context = {
      showPortalToast: (...args) => calls.push(args),
      document: { getElementById: () => ({ style: {} }) }
    };
    runInNewContext(read(path), context);

    context.showToast('Message', 'warning');
    assert.deepEqual(calls[0], ['Message', 'warning', expectedDelay], path);

    context.showToast('Default');
    assert.deepEqual(calls[1], ['Default', 'success', expectedDelay], path);
  }
});
