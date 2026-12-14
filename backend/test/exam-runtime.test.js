import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import test from 'node:test';

function run(path, context) {
  return runInContext(readFileSync(new URL(`../../js/${path}`, import.meta.url), 'utf8'), context);
}

test('countdown replaces its interval, catches up after a late tick, and expires once', () => {
  let now = 1000;
  let sequence = 0;
  const timers = new Map();
  const ticks = [];
  let expired = 0;
  const context = createContext({
    Date: { now: () => now },
    setInterval(fn) { timers.set(++sequence, fn); return sequence; },
    clearInterval(id) { timers.delete(id); }
  });
  run('student/exam/timer.js', context);
  context.startExamCountdown(3000, remaining => ticks.push(remaining), () => expired++);
  context.startExamCountdown(3000, remaining => ticks.push(remaining), () => expired++);
  assert.equal(timers.size, 1);
  now = 4500;
  for (const tick of timers.values()) tick();
  assert.deepEqual(ticks, [2000, 2000, 0]);
  assert.equal(timers.size, 0);
  assert.equal(expired, 1);
});

test('browser storage falls back to the current tab and clears values when access throws', () => {
  const context = createContext({});
  run('shared/browser-storage.js', context);
  Object.defineProperty(context, 'sessionStorage', { get() { throw new Error('storage disabled'); } });
  assert.equal(context.readBrowserStorage('sessionStorage', 'cache'), null);
  context.writeBrowserStorage('sessionStorage', 'cache', 'saved');
  assert.equal(context.readBrowserStorage('sessionStorage', 'cache'), 'saved');
  context.removeBrowserStorage('sessionStorage', 'cache');
  assert.equal(context.readBrowserStorage('sessionStorage', 'cache'), null);
});

test('exam time advances from the server clock when the device clock changes', () => {
  let wallClock = 5000;
  let elapsed = 100;
  const context = createContext({
    examState: { clock: { serverTime: 5000, receivedAt: 100 } },
    performance: { now: () => elapsed },
    Date: { now: () => wallClock }
  });
  run('student/exam/timer.js', context);
  wallClock = 2000;
  elapsed = 2100;
  assert.equal(context.examNow(), 7000);
});

test('scenario selection is computed from the saved answer in original option order', () => {
  const context = createContext({});
  run('student/exam/state.js', context);
  const selection = context.scenarioChoiceSelection;
  assert.equal(selection(['other:4', 'part:2'], 'part', '0', true).join(','), '0,2');
  assert.equal(selection(['part:0,2'], 'part', '2', true).join(','), '0');
  assert.equal(selection(['part:0,2'], 'part', '2', false).join(','), '2');
});
