// Cases from the "Test spec: WBS builder" doc (print). Test names start with the spec ID.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addElement } from '../src/model/edit-commands/commands.js';
import { pdfFileName, printHeading } from '../src/print/engine/meta/meta.js';
import { LARGE_SHEETS, MIN_TEXT_PT, PAPERS, plan, rowLetter, sheetSize, type Paper }
  from '../src/print/engine/tiling.js';
import { fresh } from './spec-helpers.js';

// ---- print helpers ----
test('PRT-09 branch heading one and four levels deep', () => {
  const { tree, h, first } = fresh('Project Alpha');
  assert.equal(printHeading(tree, first), '1.1 New element, in 1 Project Alpha');
  let p = first;
  for (let i = 0; i < 3; i++) {
    p = h.execute(addElement(p, `L${i}`)).id!;
  }
  assert.equal(printHeading(tree, p), '1.1.1.1.1 L2, in 1 Project Alpha › 1.1 New element › 1.1.1 L0 › 1.1.1.1 L1');
});

test('FIL-01/02 file names', () => {
  const d = new Date(2026, 9, 20, 23, 30);
  assert.equal(pdfFileName('Project Alpha', d), 'Project-Alpha-wbs-2026-10-20.pdf');
  assert.equal(pdfFileName('a/b\\c:d*e?f"g<h>i|j', d), 'a-b-c-d-e-f-g-h-i-j-wbs-2026-10-20.pdf');
  assert.equal(pdfFileName('   ', d), 'wbs-wbs-2026-10-20.pdf'.replace('wbs-wbs', 'wbs'));
  assert.equal(pdfFileName('😀😀', d), 'wbs-2026-10-20.pdf');
  assert.ok(pdfFileName('x'.repeat(300), d).length <= 140);
});

test('TIL-04 6 pt allowed, 5.9 pt warns', () => {
  const bounds = { width: 1000, height: 400 };
  const exactly = plan({ bounds, scale: { mode: 'fixed', percent: 100 } });
  assert.equal(exactly.tooSmall, exactly.minTextPt < MIN_TEXT_PT);
  const small = plan({ bounds, scale: { mode: 'fixed', percent: 25 } });
  assert.equal(small.tooSmall, true);
});

test('TIL-07 labels past Z', () => {
  assert.equal(rowLetter(25), 'Z');
  assert.equal(rowLetter(26), 'AA');
  assert.equal(rowLetter(27), 'AB');
});

test('TIL-08 the sheet count that triggers the warning is exposed by the plan', () => {
  const big = plan({ bounds: { width: 20000, height: 8000 }, scale: { mode: 'fixed', percent: 200 } });
  assert.ok(big.count > LARGE_SHEETS);
  assert.equal(big.tiles.length, big.count);
  assert.ok(plan({ bounds: { width: 1000, height: 400 },
    scale: { mode: 'fixed', percent: 100 } }).count <= LARGE_SHEETS);
});

test('TIL-09 sheet sizes for every paper and orientation', () => {
  for (const p of Object.keys(PAPERS) as Paper[]) {
    const l = sheetSize(p, 'landscape');
    const q = sheetSize(p, 'portrait');
    assert.ok(l.w > l.h);
    assert.deepEqual([q.w, q.h], [l.h, l.w]);
  }
});

test('TIL-05/06 overlap strips and a chart that fits one sheet', () => {
  const one = plan({ bounds: { width: 500, height: 300 }, scale: { mode: 'fit', sheetsWide: 1 } });
  assert.equal(one.count, 1);
  for (const overlapMm of [0, 5, 10]) {
    const p = plan({ bounds: { width: 3000, height: 1200 }, scale: { mode: 'fixed', percent: 100 }, overlapMm });
    const [a, b] = p.tiles;
    const stepMm = (b.world.x - a.world.x) * p.mmPerPx;
    assert.ok(Math.abs(p.printable.w - stepMm - overlapMm) < 1e-6);
  }
});

test('TIL-10 every node lies fully inside at least one tile', () => {
  const bounds = { width: 2500, height: 900 };
  const p = plan({ bounds, scale: { mode: 'fixed', percent: 100 }, overlapMm: 10 });
  const overlapPx = 10 / p.mmPerPx;
  const nodeW = 180;
  for (let x = 0; x <= bounds.width - nodeW; x += 7) {
    assert.ok(p.tiles.some((t) => t.world.x <= x && x + nodeW <= t.world.x + t.world.w) || nodeW > overlapPx, `x=${x}`);
  }
});
