import test from 'node:test';
import assert from 'node:assert/strict';
import { fmtEffort, fmtTotal } from '../src/view/format.js';

test('effort and totals spell the units out, singular only for exactly one', () => {
  assert.equal(fmtEffort({ value: 1, unit: 'pd' }), '1 person-day');
  assert.equal(fmtEffort({ value: 1.5, unit: 'pd' }), '1.5 person-days');
  assert.equal(fmtEffort({ value: 12, unit: 'ph' }), '12 person-hours');
  assert.equal(fmtEffort(null), '–');
  assert.equal(fmtTotal(36, 'pd', 8), '4.5 person-days');
  assert.equal(fmtTotal(8, 'pd', 8), '1.0 person-day');
  assert.equal(fmtTotal(36, 'ph', 8), '36.0 person-hours');
});
