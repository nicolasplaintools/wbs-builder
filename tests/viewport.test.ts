import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_SCALE, MIN_SCALE, fit, reveal, zoomAt, type Viewport } from '../src/chart/viewport.js';
import { wrapText } from '../src/present/text.js';

const toScreen = (vp: Viewport, x: number, y: number): [number, number] => [x * vp.scale + vp.tx, y * vp.scale + vp.ty];

test('zoomAt keeps the point under the pointer fixed and clamps to 10%-400%', () => {
  const vp = { scale: 1, tx: 30, ty: -20 };
  const z = zoomAt(vp, 2, 200, 150);
  const [sx, sy] = toScreen(z, (200 - vp.tx) / vp.scale, (150 - vp.ty) / vp.scale);
  assert.ok(Math.abs(sx - 200) < 1e-9 && Math.abs(sy - 150) < 1e-9);
  assert.equal(zoomAt(vp, 1000, 0, 0).scale, MAX_SCALE);
  assert.equal(zoomAt(vp, 1e-6, 0, 0).scale, MIN_SCALE);
});

test('fit centres the chart, shrinks big charts and never zooms in past 100%', () => {
  const small = fit({ width: 200, height: 100 }, { w: 1000, h: 800 });
  assert.equal(small.scale, 1);
  assert.equal(small.tx, 400);
  const big = fit({ width: 4000, height: 1000 }, { w: 1000, h: 800 }, 50);
  assert.equal(big.scale, 900 / 4000);
  const huge = fit({ width: 1e6, height: 1e6 }, { w: 1000, h: 800 });
  assert.equal(huge.scale, MIN_SCALE);
});

test('reveal pans the minimum distance and leaves visible nodes alone', () => {
  const size = { w: 800, h: 600 };
  const vp = { scale: 1, tx: 0, ty: 0 };
  assert.equal(reveal(vp, { x: 100, y: 100, w: 180, h: 60 }, size), vp);
  const right = reveal(vp, { x: 900, y: 100, w: 180, h: 60 }, size);
  assert.equal(900 + 180 + right.tx, size.w - 40);
  const up = reveal(vp, { x: 100, y: -200, w: 180, h: 60 }, size);
  assert.equal(-200 + up.ty, 40);
});

test('wrapText wraps on words, breaks long words, truncates with an ellipsis', () => {
  const m = (s: string): number => s.length;
  assert.deepEqual(wrapText('Back end API', 8, m), ['Back end', 'API']);
  assert.deepEqual(wrapText('abcdefghij', 4, m), ['abcd', 'efgh', 'ij']);
  assert.deepEqual(wrapText('', 4, m), ['']);
  assert.deepEqual(wrapText('one two three four five six', 9, m, 2), ['one two', 'three…']);
  assert.ok(wrapText('x'.repeat(100), 10, m, 3).at(-1)!.endsWith('…'));
  assert.ok(wrapText('x'.repeat(100), 10, m, 3).every((l) => l.length <= 10));
});
