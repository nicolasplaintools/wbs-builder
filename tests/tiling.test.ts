import test from 'node:test';
import assert from 'node:assert/strict';
import { MM_PER_PX, defaultScale, minTextPt, plan, printableSize, rowLetter, sheetSize, suggestSheetsWide,
  type Orientation, type Paper, type Scale } from '../src/print/engine/tiling.js';
import { must } from './helpers.js';

const A4: { paper: Paper; orientation: Orientation; overlapMm: number } = { paper: 'A4', orientation: 'landscape',
  overlapMm: 5 };
const near = (a: number, b: number, eps = 1e-6): void => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('sheet sizes and printable areas (12 mm margins)', () => {
  assert.deepEqual(sheetSize('A4', 'landscape'), { w: 297, h: 210 });
  assert.deepEqual(sheetSize('A4', 'portrait'), { w: 210, h: 297 });
  near(printableSize('A4', 'landscape').w, 273);
  near(printableSize('A4', 'landscape').h, 186);
  assert.deepEqual(sheetSize('Letter', 'landscape'), { w: 279.4, h: 215.9 });
});

test('fit enlarges a small chart to the full width of the sheet', () => {
  const p = plan({ ...A4, bounds: { width: 600, height: 300 }, scale: { mode: 'fit', sheetsWide: 1 } });
  assert.equal(p.count, 1);
  near(p.mmPerPx, 273 / 600); // A4 landscape: 297 mm less two 12 mm margins, a chart of 600 px fills it
  assert.ok(p.mmPerPx > MM_PER_PX);
  assert.equal(p.label, '1 sheet, 1 × 1');
});

test('fit never enlarges beyond the largest fixed scale, 200%', () => {
  const p = plan({ ...A4, bounds: { width: 100, height: 50 }, scale: { mode: 'fit', sheetsWide: 1 } });
  near(p.mmPerPx, 2 * MM_PER_PX);
});

test('fit to N sheets wide: widths and the overlap add up exactly', () => {
  const bounds = { width: 4000, height: 600 };
  const p = plan({ ...A4, bounds, scale: { mode: 'fit', sheetsWide: 3 } });
  near(p.mmPerPx, (3 * 273 - 2 * 5) / 4000);
  assert.equal(p.cols, 3);
  near(bounds.width * p.mmPerPx, 3 * 273 - 2 * 5);
  const [t0, t1, t2] = p.tiles;
  near(t1.world.x - t0.world.x, (273 - 5) / p.mmPerPx);
  near(t2.world.x + t2.world.w, bounds.width); // last tile ends exactly at the chart edge
});

test('fixed percent: 100% of a known size gives the expected grid and overlaps', () => {
  // 3000 x 1500 px = 793.75 x 396.875 mm at 100%
  const p = plan({ ...A4, bounds: { width: 3000, height: 1500 }, scale: { mode: 'fixed', percent: 100 } });
  assert.equal(p.cols, 3); // 273 + 268 + 268 = 809 >= 793.75, 273 + 268 = 541 < 793.75
  assert.equal(p.rows, 3); // 186 + 181 + 181 = 548; 186 + 181 = 367 < 396.9
  assert.equal(p.count, 9);
  assert.deepEqual(p.tiles.map((t) => t.label), ['A1', 'A2', 'A3', 'B1', 'B2', 'B3', 'C1', 'C2', 'C3']);
  const a2 = p.tiles[1];
  near(a2.world.x, (273 - 5) / MM_PER_PX);
  near(a2.world.w, 273 / MM_PER_PX);
  assert.equal(p.label, '9 sheets, 3 × 3');
});

test('overlap 0 / 10 mm, orientation and paper change the grid', () => {
  const bounds = { width: 2500, height: 800 };
  const s: Scale = { mode: 'fixed', percent: 100 };
  const base = plan({ ...A4, bounds, scale: s, overlapMm: 0 });
  assert.equal(base.cols, Math.ceil((2500 * MM_PER_PX) / 273));
  assert.ok(plan({ ...A4, bounds, scale: s, overlapMm: 10 }).cols >= base.cols);
  assert.ok(plan({ ...A4, bounds, scale: s, orientation: 'portrait' }).cols > base.cols);
  assert.ok(plan({ ...A4, bounds, scale: s, paper: 'A3' }).cols < base.cols);
});

test('an exact fit does not add a sheet; one pixel over does', () => {
  const exact = { width: 273 / MM_PER_PX, height: 100 };
  assert.equal(plan({ ...A4, bounds: exact, scale: { mode: 'fixed', percent: 100 } }).cols, 1);
  assert.equal(plan({ ...A4, bounds: { ...exact, width: exact.width + 2 },
    scale: { mode: 'fixed', percent: 100 } }).cols, 2);
});

test('minimum readable text: 6 pt warning and the suggested number of sheets', () => {
  near(minTextPt(MM_PER_PX), 11.5 * 0.75); // 100% = 8.625 pt
  const wide = { ...A4, bounds: { width: 12000, height: 1000 } };
  const one = plan({ ...wide, scale: { mode: 'fit', sheetsWide: 1 } });
  assert.equal(one.tooSmall, true);
  const n = must(suggestSheetsWide(wide));
  assert.ok(n > 1 && n <= 10);
  assert.equal(plan({ ...wide, scale: { mode: 'fit', sheetsWide: n } }).tooSmall, false);
  assert.equal(plan({ ...wide, scale: { mode: 'fit', sheetsWide: n - 1 } }).tooSmall, true);
  assert.equal(suggestSheetsWide({ ...A4, bounds: { width: 1e6, height: 100 } }), null);
});

test('default scale: 1 sheet wide when readable, else 100%', () => {
  assert.deepEqual(defaultScale({ ...A4, bounds: { width: 1400, height: 600 } }), { mode: 'fit', sheetsWide: 1 });
  assert.deepEqual(defaultScale({ ...A4, bounds: { width: 12000, height: 600 } }), { mode: 'fixed', percent: 100 });
});

test('row letters continue past Z', () => {
  assert.deepEqual([0, 1, 25, 26, 27, 51, 52].map(rowLetter), ['A', 'B', 'Z', 'AA', 'AB', 'AZ', 'BA']);
});

test('percent and sheet counts are clamped to the allowed ranges', () => {
  const b = { width: 3000, height: 1000 };
  near(plan({ ...A4, bounds: b, scale: { mode: 'fixed', percent: 5 } }).mmPerPx, 0.25 * MM_PER_PX);
  near(plan({ ...A4, bounds: b, scale: { mode: 'fixed', percent: 900 } }).mmPerPx, 2 * MM_PER_PX);
  assert.ok(plan({ ...A4, bounds: { width: 1e5, height: 100 }, scale: { mode: 'fit', sheetsWide: 99 } }).cols <= 10);
});
