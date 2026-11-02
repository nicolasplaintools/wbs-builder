// Progress plan, step 4: the words of the Progress view.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Progress } from '../src/model/progress.js';
import { effortCandidates, overrunToken, progressDescription, progressHeading, progressLines, summaryText }
  from '../src/view/progress-format.js';

const base: Progress = { planned: 56, actual: 24, remaining: 32, forecast: 56, percent: 42, status: 'inProgress',
  needsEstimate: false, rough: false, empty: false }; // hours, 8 hours a day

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

test('PRG-20 the part of the forecast beyond the plan is marked on the effort line and read out', () => {
  const over: Progress = { ...base, planned: 40 }; // plan 5 pd, forecast 7 pd
  assert.deepEqual(progressLines(over, 'pd', 8), ['3 / 7 pd +2 · 42%', '3 / 7 +2 · 42%', '3 / 7 +2']);
  assert.deepEqual(effortCandidates(over, 'pd', 8)[0], { before: '3 / 7 pd ', over: '+2', after: ' · 42%' });
  assert.match(progressDescription(over, 'pd', 8), /, 2 person-days over plan$/);
  assert.equal(overrunToken({ ...over, forecast: 48 }, 'pd', 8), '+1');
  assert.equal(overrunToken({ ...over, planned: 56 }, 'pd', 8), ''); // exactly on plan
  assert.equal(overrunToken({ ...over, planned: 0 }, 'pd', 8), ''); // nothing planned: no plan to exceed
  assert.equal(overrunToken({ ...over, planned: 55.999 }, 'pd', 8), ''); // too small to show
  assert.equal(overrunToken({ ...over, forecast: 20 }, 'pd', 8), ''); // under plan
});

test('PRG-20 the toolbar summary and the print heading say how far the project is over plan', () => {
  const over: Progress = { ...base, planned: 40 };
  assert.equal(summaryText(over, 'pd', 8), 'Project 42% · Forecast 7 pd · +2 over plan');
  assert.equal(summaryText(base, 'pd', 8), 'Project 42% · Forecast 7 pd');
  assert.equal(progressHeading(over, 'pd', 8), 'Progress · 42% · Forecast 7 pd · +2 over plan');
  assert.equal(progressHeading(base, 'pd', 8), 'Progress · 42% · Forecast 7 pd');
});
