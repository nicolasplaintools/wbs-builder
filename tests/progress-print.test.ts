// Progress plan, step 6: the Progress view in print (PRG-11): the same sheets, black and white, with figures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { markDone, setProgress } from '../src/model/edit-commands/progress-commands.js';
import { progressOf } from '../src/model/calc/progress.js';
import { pdfFileName } from '../src/print/engine/meta/meta.js';
import { buildPrintModel, tileSvg, tileTexts } from '../src/print/engine/drawing/svg.js';
import { PAPERS, plan, type Orientation, type Paper } from '../src/print/engine/tiling.js';
import { progressHeading } from '../src/present/progress-format.js';
import { sample } from './helpers.js';

const pd = (value: number) => ({ value, unit: 'pd' as const });
const whole = (m: ReturnType<typeof buildPrintModel>) => ({ x: -50, y: -50, w: m.bounds.width + 100,
  h: m.bounds.height + 100 });

function withProgress() {
  const s = sample(); // Design 3 pd and Build 12 ph in package A; B holds the planning package B1
  s.h.execute(setProgress(s.a1, { actual: pd(1) }));
  s.h.execute(markDone(s.a2));
  return s;
}

test('PRG-11 the Progress print has the same layout, page count and boxes as the Plan print', () => {
  const { tree } = withProgress();
  for (const content of ['full', 'effort'] as const) {
    const plain = buildPrintModel(tree, { content });
    const prog = buildPrintModel(tree, { content, view: 'progress' });
    assert.equal(prog.view, 'progress');
    assert.deepEqual(prog.bounds, plain.bounds);
    for (const paper of Object.keys(PAPERS) as Paper[]) {
      for (const orientation of ['landscape', 'portrait'] as Orientation[]) {
        const scale = { mode: 'fit', sheetsWide: 2 } as const;
        assert.equal(plan({ bounds: prog.bounds, paper, orientation, scale, overlapMm: 5 }).count,
          plan({ bounds: plain.bounds, paper, orientation, scale, overlapMm: 5 }).count, `${paper} ${orientation}`);
      }
    }
  }
});

test('PRG-11 boxes carry figures, an outlined bar with a solid fill, and status marks', () => {
  const { tree, a1, a2 } = withProgress();
  const m = buildPrintModel(tree, { view: 'progress' });
  const totals = Object.fromEntries(m.nodes.map((n) => [n.p.id, n.total]));
  assert.match(totals[a1], /^1 \/ 3( pd)? · 33%$/);
  assert.match(totals[a2], /^1\.5 \/ 1\.5( pd)? · 100%$|^12 \/ 12( ph)? · 100%$/); // 12 ph, in its own unit
  const svg = tileSvg(m, whole(m));
  assert.ok((svg.match(/stroke-width="0.75"/g) ?? []).length >= 2, 'tracks'); // an outlined track per box
  assert.ok(svg.includes('rx="1.5" fill="#000"'), 'solid fill');
  assert.ok(svg.includes('M0 -2.8 A2.8 2.8 0 0 1 0 2.8 Z'), 'in-progress mark'); // Design
  assert.ok(svg.includes('stroke="#fff" stroke-width="1.4"'), 'done mark'); // Build
  // the plan print has none of it
  const plain = buildPrintModel(tree);
  assert.ok(!tileSvg(plain, whole(plain)).includes('stroke-width="0.75"'));
});

test('PRG-11 everything in the Progress print is black, white or gray', () => {
  const { tree } = withProgress();
  const m = buildPrintModel(tree, { view: 'progress' });
  const svg = tileSvg(m, whole(m));
  const colours = [...svg.matchAll(/(?:fill|stroke)="(#[0-9a-fA-F]{3,6})"/g)].map((x) => x[1]);
  assert.ok(colours.length > 10);
  for (const c of colours) {
    const hex = c.length === 4 ? [...c.slice(1)].map((d) => d + d).join('') : c.slice(1);
    assert.equal(new Set([hex.slice(0, 2), hex.slice(2, 4), hex.slice(4, 6)]).size, 1, c);
  }
  for (const t of tileTexts(m, whole(m))) {
    assert.match(t.fill, /^#(000|444|555|999)$/, t.str);
  }
});

test('PRG-11 names and codes only carry no figures even in the Progress view', () => {
  const { tree } = withProgress();
  const m = buildPrintModel(tree, { content: 'names', view: 'progress' });
  assert.equal(m.view, 'plan');
  assert.ok(!tileSvg(m, whole(m)).includes('stroke-width="0.75"'));
  assert.ok(m.nodes.every((n) => n.total === ''));
});

test('PRG-11 an activity that needs an estimate prints a question mark badge, and a done one a muted name', () => {
  const { tree, h, a1, a2 } = withProgress();
  h.execute(setProgress(a1, { actual: pd(3) })); // as much as planned, no remaining
  const m = buildPrintModel(tree, { view: 'progress' });
  const texts = tileTexts(m, whole(m));
  assert.ok(texts.some((t) => t.str === '?'), 'question mark');
  const done = m.nodes.find((n) => n.p.id === a2)!;
  assert.ok(texts.some((t) => t.str === done.lines[0] && t.fill === '#444'), 'muted name of a done activity');
  assert.equal(progressOf(tree).get(a1)!.status, 'needsEstimate');
});

test('PRG-11 the sheet header line and the file name for Progress', () => {
  const { tree } = withProgress();
  const root = progressOf(tree).get(tree.rootId)!;
  assert.match(progressHeading(root, 'pd', 8), /^Progress · \d+% · Forecast [\d.]+ pd$/);
  assert.equal(progressHeading({ ...root, empty: true }, 'pd', 8), 'Progress · No activities yet');
  assert.match(progressHeading(root, 'ph', 8, 'Progress of this branch'), /^Progress of this branch · \d+% · Forecast/);
  const d = new Date(2026, 10, 2);
  assert.equal(pdfFileName('Project Alpha', d), 'Project-Alpha-wbs-2026-11-02.pdf');
  assert.equal(pdfFileName('Project Alpha', d, 'progress'), 'Project-Alpha-wbs-2026-11-02-progress.pdf');
});

test('PRG-20 an overrun prints as a gray pill with black text, still without colour', () => {
  const s = sample();
  s.h.execute(setProgress(s.a1, { actual: pd(1), remaining: pd(5) })); // Design planned 3 pd, forecast 6 pd
  const m = buildPrintModel(s.tree, { view: 'progress' });
  const design = m.nodes.find((n) => n.p.id === s.a1)!;
  assert.equal(design.over, '+3');
  const svg = tileSvg(m, whole(m), { texts: true });
  assert.match(svg, /fill="#C8C8C8"/);
  assert.ok(tileTexts(m, whole(m)).some((t) => t.str === '+3' && t.fill === '#000'));
  for (const [, hex] of svg.matchAll(/#([0-9a-f]{6})/gi)) { // every colour is gray: equal red, green and blue
    assert.equal(hex.slice(0, 2), hex.slice(2, 4), hex);
    assert.equal(hex.slice(2, 4), hex.slice(4), hex);
  }
});
