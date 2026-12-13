// Progress plan, step 4: the words of the Progress view.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Progress } from '../src/model/calc/progress.js';
import { barPieces, effortLine, overrunToken, progressDescription, progressHeading, progressLines, summaryText,
  underrunToken, varianceToken }
  from '../src/present/progress-format.js';

const base: Progress = { planned: 56, actual: 24, remaining: 32, forecast: 56, over: 0, under: 0, percent: 42,
  status: 'inProgress', needsEstimate: false, rough: false, empty: false }; // hours, 8 hours a day

test('PRG-view the effort line, longest first, shortens without losing the figures', () => {
  assert.deepEqual(progressLines(base, 'pd', 8), ['3 / 7 pd · 42%', '3 / 7 · 42%', '3 / 7']);
  assert.deepEqual(progressLines({ ...base, actual: 0, percent: 0, status: 'notStarted' }, 'pd', 8),
    ['0 / 7 pd', '0 / 7']); // no percent while nothing is recorded
  assert.deepEqual(progressLines({ ...base, status: 'needsEstimate', needsEstimate: true }, 'ph', 8)[0],
    '24 / 56? ph · 42%');
  assert.equal(progressLines({ ...base, rough: true }, 'pd', 8)[0], '~3 / 7 pd · 42%');
  assert.deepEqual(progressLines({ ...base, empty: true }, 'pd', 8), ['–']);
  const cancelled = { ...base, actual: 0, remaining: 0, forecast: 0, percent: 100, status: 'done' as const };
  assert.equal(progressLines(cancelled, 'pd', 8)[0], '0 / 0 pd · 100%');
  const done = { ...base, actual: 88, remaining: 0, forecast: 88, percent: 100, status: 'done' as const };
  assert.deepEqual(progressLines(done, 'pd', 8), ['11 / 11 pd · 100%', '11 / 11 · 100%', '11 · 100%', '11 / 11']);
  assert.equal(effortLine(done, 'pd', 8, 11 * 6.4), '11 · 100%'); // too narrow for "11 / 11 · 100%": keeps the percent
});

test('PRG-18 the description reads name-free: actual of forecast, percent, status', () => {
  assert.equal(progressDescription(base, 'pd', 8), '3 of 7 person-days, 42 percent, in progress');
  assert.equal(progressDescription({ ...base, forecast: 8, actual: 8, percent: 99, status: 'needsEstimate',
    needsEstimate: true }, 'pd', 8), '1 of 1 person-day, 99 percent, needs a remaining estimate');
  assert.match(progressDescription({ ...base, needsEstimate: true }, 'pd', 8), /some work needs a remaining estimate/);
  assert.equal(progressDescription({ ...base, empty: true }, 'pd', 8), 'no activities yet');
});

test('PRG-view the toolbar summary names percent and forecast, or says there is nothing yet', () => {
  assert.equal(summaryText(base, 'pd', 8), 'Project 42% · Forecast 7 pd');
  assert.equal(summaryText({ ...base, planned: 1024, forecast: 1024 }, 'ph', 8), 'Project 42% · Forecast 1024 ph');
  assert.equal(summaryText({ ...base, empty: true }, 'pd', 8), 'No activities yet');
});

test('PRG-20 the amount beyond the plan is worked out and read out', () => {
  const over: Progress = { ...base, planned: 40, over: 16 }; // plan 5 pd, forecast 7 pd
  assert.equal(progressLines(over, 'pd', 8)[0], '3 / 7 pd · 42%'); // the line itself stays as it is
  assert.match(progressDescription(over, 'pd', 8), /, 2 person-days over plan$/);
  assert.equal(overrunToken({ ...over, over: 8 }, 'pd', 8), '+1');
  assert.equal(overrunToken({ ...over, over: 0 }, 'pd', 8), ''); // exactly on plan
  assert.equal(overrunToken({ ...over, over: 0.001 }, 'pd', 8), ''); // too small to show
  assert.equal(overrunToken({ ...over, over: 0, under: 8 }, 'pd', 8), ''); // under plan is not an overrun
});

test('PRG-21 the savings against the plan are worked out, read out and shown next to an overrun', () => {
  const saved: Progress = { ...base, planned: 64, under: 8 }; // plan 8 pd, forecast 7 pd
  assert.equal(underrunToken(saved, 'pd', 8), '\u22121');
  assert.equal(underrunToken({ ...saved, under: 0 }, 'pd', 8), '');
  assert.equal(underrunToken({ ...saved, under: 0.001 }, 'pd', 8), '');
  assert.equal(varianceToken(saved, 'pd', 8), '\u22121');
  assert.equal(varianceToken({ ...saved, over: 24 }, 'pd', 8), '+3 \u22121'); // a package with both
  assert.equal(varianceToken({ ...saved, under: 0 }, 'pd', 8), '');
  assert.equal(varianceToken({ ...saved, empty: true, under: 8 }, 'pd', 8), '');
  assert.match(progressDescription(saved, 'pd', 8), /, 1 person-day under plan$/);
  assert.match(progressDescription({ ...saved, over: 24 }, 'pd', 8),
    /, 3 person-days over plan, 1 person-day under plan$/);
  assert.equal(summaryText(saved, 'pd', 8), 'Project 42% \u00b7 Forecast 7 pd \u00b7 \u22121 under plan');
  assert.equal(summaryText({ ...saved, over: 24 }, 'pd', 8),
    'Project 42% \u00b7 Forecast 7 pd \u00b7 +3 over plan \u00b7 \u22121 under plan');
  assert.equal(barPieces(saved, 100).length, 1); // the bar needs no step: nothing goes beyond the plan
});

test('PRG-20 the toolbar summary and the print heading say how far the project is over plan', () => {
  const over: Progress = { ...base, planned: 40, over: 16 };
  assert.equal(summaryText(over, 'pd', 8), 'Project 42% · Forecast 7 pd · +2 over plan');
  assert.equal(summaryText(base, 'pd', 8), 'Project 42% · Forecast 7 pd');
  assert.equal(progressHeading(over, 'pd', 8), 'Progress · 42% · Forecast 7 pd · +2 over plan');
  assert.equal(progressHeading(base, 'pd', 8), 'Progress · 42% · Forecast 7 pd');
});

test('PRG-20 the bar: one piece within the plan, a thin planned piece and a thicker one beyond it', () => {
  assert.deepEqual(barPieces(base, 100), [{ x: 0, w: 100, fill: 42, thin: false }]);
  // plan 5 pd (40 h), 3 pd spent, 4 pd to go: forecast 7 pd; the plan is 5/7 of the bar
  const over: Progress = { ...base, planned: 40, actual: 24, remaining: 32, forecast: 56 };
  const [plan, beyond] = barPieces(over, 70);
  assert.deepEqual([plan.x, plan.w, plan.fill, plan.thin], [0, 50, 30, true]);
  assert.deepEqual([beyond.x, beyond.w, beyond.fill, beyond.thin], [50, 20, 0, false]);
  // 6 pd spent of a 5 pd plan with 2 pd to go: the plan is full and 1 pd of the part beyond is work done
  const spent: Progress = { ...base, planned: 40, actual: 48, remaining: 16, forecast: 64 };
  const [p1, p2] = barPieces(spent, 80);
  assert.deepEqual([p1.w, p1.fill, p2.w, p2.fill], [50, 50, 30, 10]);
  assert.deepEqual(barPieces({ ...base, empty: true }, 100), []);
});
