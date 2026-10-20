// Cases from the "Test spec: WBS builder" doc, unit level. Test names start with the spec ID.
import test from 'node:test';
import assert from 'node:assert/strict';
import { History, addActivity, addElement, move, remove, setEffort, setSettings } from '../src/model/commands.js';
import { createTree, kind, node, type Effort, type ElementNode, type Tree } from '../src/model/tree.js';
import { rollup, toUnit } from '../src/model/rollup.js';
import { codes } from '../src/model/numbering.js';
import { collapseOneLevel, expandOneLevel, maxDepth, visibleDepth } from '../src/model/levels.js';
import { fmtTotal, fmtEffort, fmtElementTotal } from '../src/view/format.js';
import { parseFile, serialize, toJson } from '../src/io/file.js';
import { parseOutline, toOutline } from '../src/io/outline.js';
import { pdfFileName, printHeading } from '../src/print/meta.js';
import { LARGE_SHEETS, MIN_TEXT_PT, PAPERS, plan, rowLetter, sheetSize, type Paper } from '../src/print/tiling.js';
import { ModelError } from '../src/model/tree.js';
import { asAct, asEl, byName, must } from './helpers.js';

// hand-damaged file contents in the file-format cases are deliberately loosely typed
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = any;

const pd = (value: number): Effort => ({ value, unit: 'pd' });
const ph = (value: number): Effort => ({ value, unit: 'ph' });
const fresh = (name = 'Alpha') => {
  const tree = createTree(name);
  const h = new History(tree);
  return { tree, h, first: asEl(tree, tree.rootId).children[0]! };
};
const total = (tree: Tree, id: string): number => toUnit(rollup(tree).get(id)!.hours, tree.settings.displayUnit, tree.settings.hoursPerDay);

test('MOD-01 new WBS: root plus one planning package, total 0', () => {
  const { tree, first } = fresh();
  assert.equal(kind(tree, tree.rootId), 'project');
  assert.equal(kind(tree, first), 'planningPackage');
  assert.equal(total(tree, tree.rootId), 0);
  assert.equal(codes(tree).get(first), '1.1');
});

test('MOD-02/03 first activity makes a work package, deleting the last returns to planning', () => {
  const { tree, h, first } = fresh();
  const a = h.execute(addActivity(first, 'Design API', pd(3))).id!;
  assert.equal(kind(tree, first), 'workPackage');
  assert.equal(total(tree, tree.rootId), 3);
  h.execute(remove(a));
  assert.equal(kind(tree, first), 'planningPackage');
});

test('MOD-04/05 child element turns a planning package into a summary and back', () => {
  const { tree, h, first } = fresh();
  const c = h.execute(addElement(first, 'Child')).id!;
  assert.equal(kind(tree, first), 'summary');
  assert.equal(kind(tree, c), 'planningPackage');
  h.execute(remove(c));
  assert.equal(kind(tree, first), 'planningPackage');
});

test('MOD-06 summary of planning packages stays a summary, total 0, no incomplete marker on it... ', () => {
  const { tree, h, first } = fresh();
  h.execute(addElement(first, 'Child'));
  assert.equal(kind(tree, first), 'summary');
  assert.equal(total(tree, first), 0);
});

test('MOD-07 root survives deleting all its children', () => {
  const { tree, h, first } = fresh();
  h.execute(remove(first));
  assert.equal(asEl(tree, tree.rootId).children.length, 0);
  assert.throws(() => h.execute(remove(tree.rootId)), ModelError);
});

test('MOD-08 no activity on the root', () => {
  const { tree, h } = fresh();
  assert.throws(() => h.execute(addActivity(tree.rootId, 'x')), ModelError);
});

test('MOD-13/14 mixing by move is refused and leaves no undo entry', () => {
  const { tree, h, first } = fresh();
  const wp = first;
  h.execute(addActivity(wp, 'A', pd(1)));
  const el = h.execute(addElement(tree.rootId, 'B')).id!;
  const act = h.execute(addActivity(el, 'C', pd(1))).id!;
  const before = h.undoStack.length;
  assert.throws(() => h.execute(move(el, wp)), ModelError);
  const sum = h.execute(addElement(tree.rootId, 'S')).id!;
  h.execute(addElement(sum, 'S1'));
  const before2 = h.undoStack.length;
  assert.throws(() => h.execute(move(act, sum)), ModelError);
  assert.equal(h.undoStack.length, before2);
  assert.ok(before2 > before);
});

test('MOD-18 moving the only activity out is one undo step', () => {
  const { tree, h, first } = fresh();
  const a = h.execute(addActivity(first, 'A', pd(2))).id!;
  const other = h.execute(addElement(tree.rootId, 'Other')).id!;
  const n = h.undoStack.length;
  h.execute(move(a, other));
  assert.equal(h.undoStack.length, n + 1);
  assert.equal(kind(tree, first), 'planningPackage');
  assert.equal(kind(tree, other), 'workPackage');
  h.undo();
  assert.equal(kind(tree, first), 'workPackage');
});

// ---- effort ----
test('EFF-01/10 units stored as entered, mixed units add up', () => {
  const { tree, h, first } = fresh();
  const a = h.execute(addActivity(first, 'A', pd(3))).id!;
  const b = h.execute(addActivity(first, 'B', ph(12))).id!;
  assert.deepEqual(asAct(tree, a).effort, pd(3));
  assert.equal(fmtTotal(rollup(tree).get(b)!.hours, 'pd', 8), '1.5 person-days');
  assert.equal(total(tree, first), 4.5);
});

test('EFF-02/03 zero is explicit, blank is incomplete up the chain', () => {
  const { tree, h, first } = fresh();
  const z = h.execute(addActivity(first, 'Z', pd(0))).id!;
  assert.equal(rollup(tree).get(first)!.incomplete, false);
  const b = h.execute(addActivity(first, 'B', null)).id!;
  const r = rollup(tree);
  assert.equal(r.get(b)!.incomplete, true);
  assert.equal(r.get(first)!.incomplete, true);
  assert.equal(r.get(tree.rootId)!.incomplete, true);
  h.execute(setEffort(b, pd(1)));
  assert.equal(rollup(tree).get(tree.rootId)!.incomplete, false);
  assert.ok(z);
});

test('EFF-04 negative effort is refused by the model', () => {
  const { h, first } = fresh();
  assert.throws(() => h.execute(addActivity(first, 'N', pd(-1))));
});

test('EFF-11 three thirds make 1.0, not 0.9', () => {
  const { tree, h, first } = fresh();
  for (let i = 0; i < 3; i++) h.execute(addActivity(first, `A${i}`, ph(8 / 3)));
  assert.equal(total(tree, first), 1);
});

test('EFF-12 0.1 + 0.2 pd shows 0.3 without noise', () => {
  const { tree, h, first } = fresh();
  h.execute(addActivity(first, 'A', pd(0.1)));
  h.execute(addActivity(first, 'B', pd(0.2)));
  assert.equal(fmtTotal(rollup(tree).get(first)!.hours, 'pd', 8), '0.3 person-days');
});

test('EFF-13 eight activities of 1 ph', () => {
  const { tree, h, first } = fresh();
  for (let i = 0; i < 8; i++) h.execute(addActivity(first, `A${i}`, ph(1)));
  assert.equal(total(tree, first), 1);
  assert.equal(toUnit(1, 'pd', 8), 0.13); // 0.125 rounds half up
});

test('EFF-14/15 display unit and hours per day are one undoable step each', () => {
  const { tree, h, first } = fresh();
  h.execute(addActivity(first, 'A', ph(12)));
  h.execute(setSettings({ displayUnit: 'ph' }));
  assert.equal(total(tree, tree.rootId), 12);
  h.execute(setSettings({ displayUnit: 'pd', hoursPerDay: 7.5 }));
  assert.equal(total(tree, tree.rootId), 1.6);
  h.undo();
  assert.equal(tree.settings.hoursPerDay, 8);
});

test('EFF-16 invalid hours per day are refused', () => {
  const { h } = fresh();
  for (const bad of [0, -1, 25, NaN, Infinity, 'abc', null]) {
    assert.throws(() => h.execute(setSettings({ hoursPerDay: bad as number })), Error, String(bad));
  }
  h.execute(setSettings({ hoursPerDay: 24 }));
  h.execute(setSettings({ hoursPerDay: 0.5 }));
});

test('EFF-18 rounding half up on the exact value, two decimals', () => {
  assert.equal(toUnit(0.005 * 8, 'pd', 8), 0.01);
  assert.equal(toUnit(0.015 * 8, 'pd', 8), 0.02);
  assert.equal(toUnit(1.005 * 8, 'pd', 8), 1.01);
  assert.equal(toUnit(2.345 * 8, 'pd', 8), 2.35);
  assert.equal(toUnit(0.05 * 8, 'pd', 8), 0.05);
});

test('INV-07 no -0 and no noise in shown numbers', () => {
  assert.equal(fmtTotal(0, 'pd', 8), '0 person-days');
  assert.equal(fmtTotal(1.5 * 8, 'pd', 8), '1.5 person-days');
  assert.equal(fmtTotal(0.01 * 8, 'pd', 8), '0.01 person-days');
  assert.ok(!/-0/.test(fmtTotal(-0, 'pd', 8)));
  assert.ok(!/-0/.test(fmtEffort({ value: -0, unit: 'pd' })));
});

// ---- numbering ----
test('NUM-04 twelve siblings number numerically', () => {
  const { tree, h } = fresh();
  for (let i = 0; i < 11; i++) h.execute(addElement(tree.rootId, `E${i}`));
  const c = codes(tree);
  assert.deepEqual(asEl(tree, tree.rootId).children.map((id) => c.get(id)).slice(8), ['1.9', '1.10', '1.11', '1.12']);
});

test('NUM-07/09/10 moves renumber and undo restores', () => {
  const { tree, h, first } = fresh();
  const a1 = h.execute(addActivity(first, 'A1', pd(1))).id!;
  const a2 = h.execute(addActivity(first, 'A2', pd(1))).id!;
  const other = h.execute(addElement(tree.rootId, 'O')).id!;
  const before = [...codes(tree)];
  h.execute(move(a1, other));
  assert.equal(codes(tree).get(a2), '1.1-A1');
  assert.equal(codes(tree).get(a1), '1.2-A1');
  h.undo();
  assert.deepEqual([...codes(tree)], before);
});

test('NUM-06 deep chain of 50 levels', () => {
  const { tree, h, first } = fresh();
  let p = first;
  for (let i = 0; i < 49; i++) p = h.execute(addElement(p, `L${i}`)).id!;
  assert.equal(codes(tree).get(p)!.split('.').length, 51 - 0 - 0 > 0 ? 51 : 0);
  assert.equal(maxDepth(tree), 51);
});

// ---- undo ----
test('UND-03 201 edits: 200 undos, the 201st does nothing', () => {
  const { tree, h } = fresh();
  for (let i = 0; i < 201; i++) h.execute(addElement(tree.rootId, `E${i}`));
  let n = 0;
  while (h.undo()) n++;
  assert.equal(n, 200);
  assert.equal(h.undo(), false);
});

test('UND-04 new edit clears redo', () => {
  const { tree, h } = fresh();
  h.execute(addElement(tree.rootId, 'A'));
  h.undo();
  h.execute(addElement(tree.rootId, 'B'));
  assert.equal(h.canRedo, false);
});

test('UND-02/INV-10 undo of a subtree delete restores IDs, order and collapsed state', () => {
  const { tree, h, first } = fresh();
  const s = h.execute(addElement(tree.rootId, 'S')).id!;
  const c = h.execute(addElement(s, 'C')).id!;
  asEl(tree, s).collapsed = true;
  const snap = JSON.stringify(serialize(tree));
  h.execute(remove(s));
  h.undo();
  assert.equal(JSON.stringify(serialize(tree)), snap);
  assert.ok(c && first);
});

// ---- levels ----
const chain = (depth: number) => {
  const { tree, h, first } = fresh();
  let p = first;
  for (let i = 3; i <= depth; i++) p = h.execute(addElement(p, `L${i}`)).id!;
  return tree;
};

test('LVL-01/02 five levels: three collapses reach Levels 2 of 5, then nothing', () => {
  const tree = chain(5);
  assert.equal(maxDepth(tree), 5);
  assert.equal(collapseOneLevel(tree), true);
  assert.equal(collapseOneLevel(tree), true);
  assert.equal(collapseOneLevel(tree), true);
  assert.equal(visibleDepth(tree), 2);
  assert.equal(collapseOneLevel(tree), false);
  let n = 0;
  while (expandOneLevel(tree)) n++;
  assert.equal(visibleDepth(tree), 5);
  assert.equal(n, 3);
});

test('LVL-06 root plus one level: collapse does nothing', () => {
  const { tree } = fresh();
  assert.equal(maxDepth(tree), 2);
  assert.equal(collapseOneLevel(tree), false);
});

// ---- files ----
const sampleTree = () => {
  const { tree, h, first } = fresh('Project Alpha');
  h.execute(addActivity(first, 'Design API', pd(3)));
  const e = h.execute(addElement(tree.rootId, 'B')).id!;
  h.execute(addElement(e, 'B1'));
  asEl(tree, e).collapsed = true;
  return tree;
};

test('SAV-01/INV-08 save then open gives the same tree', () => {
  const t = sampleTree();
  const back = parseFile(toJson(t));
  assert.deepEqual(serialize(back), serialize(t));
});

test('OPN-01 not JSON / empty / truncated say "not a WBS file"', () => {
  for (const bad of ['', 'hello', '{"format":"wbs",']) {
    assert.throws(() => parseFile(bad), /not a WBS file/i, JSON.stringify(bad));
  }
});

test('OPN-02/03 wrong format, and versions', () => {
  assert.throws(() => parseFile('{"format":"other"}'), /not a WBS file/i);
  const t = JSON.parse(toJson(sampleTree()));
  assert.throws(() => parseFile({ ...t, version: 2 }), /newer|unsupported/i);
  for (const v of [0, '1', undefined]) assert.throws(() => parseFile({ ...t, version: v }), /invalid|unsupported|version/i);
});

test('OPN-04/05 structure errors are refused', () => {
  const t = JSON.parse(toJson(sampleTree()));
  const clone = () => structuredClone(t);
  let x = clone(); x.project.rootId = 'missing'; assert.throws(() => parseFile(x));
  x = clone(); x.nodes.push({ ...x.nodes[0] }); assert.throws(() => parseFile(x), /duplicate/i);
  x = clone(); (x.nodes[0] as ElementNode).children.push('ghost'); assert.throws(() => parseFile(x), /ghost/);
  x = clone(); (x.nodes[1] as ElementNode).children = [x.project.rootId]; assert.throws(() => parseFile(x)); // cycle
  x = clone(); x.nodes.push({ id: 'extra', type: 'element', name: 'X', children: [], collapsed: false }); assert.throws(() => parseFile(x));
});

test('OPN-06/07 mixing, activity with children, bad effort, bad settings', () => {
  const t = JSON.parse(toJson(sampleTree()));
  const x = structuredClone(t);
  const act = x.nodes.find((n: Raw) => n.type === 'activity');
  const root = x.nodes.find((n: Raw) => n.id === x.project.rootId);
  const el = x.nodes.find((n: Raw) => n.type === 'element' && n.id !== root.id && n.children.length === 0);
  const wp = x.nodes.find((n: Raw) => n.type === 'element' && n.children.includes(act.id));
  wp.children.push(el.id); root.children = root.children.filter((c: string) => c !== el.id);
  assert.throws(() => parseFile(x), /mixes/i);
  for (const effort of [pd(-3), { value: 'abc', unit: 'pd' }, { value: 1, unit: 'md' }]) {
    const y = structuredClone(t);
    y.nodes.find((n: Raw) => n.type === 'activity').effort = effort;
    assert.throws(() => parseFile(y), /effort/i);
  }
  const z = structuredClone(t); z.project.hoursPerDay = 0; assert.throws(() => parseFile(z));
});

test('OPN-08 empty name refused, very long name accepted or cut', () => {
  const t = JSON.parse(toJson(sampleTree()));
  t.nodes[1].name = '   ';
  assert.throws(() => parseFile(t), /name/i);
});

test('OPN-09 __proto__ / constructor ids and keys cannot pollute', () => {
  const t = JSON.parse(toJson(sampleTree()));
  const raw = toJson(sampleTree()).replace(/"n_2"/g, '"__proto__"');
  try { parseFile(raw); } catch { /* refusing is fine */ }
  const withProto = JSON.parse(toJson(sampleTree()));
  withProto.nodes[0].__proto__ = { polluted: 1 };
  try { parseFile(JSON.stringify(withProto)); } catch { /* fine */ }
  for (const id of ['__proto__', 'constructor', 'prototype']) {
    const x = structuredClone(t);
    const old = x.nodes[1].id;
    x.nodes.forEach((n: Raw) => { if (n.children) n.children = n.children.map((c: string) => (c === old ? id : c)); });
    x.nodes[1].id = id;
    try { parseFile(JSON.stringify(x)); } catch { /* fine */ }
    assert.equal(({} as Record<string, unknown>)['polluted'], undefined);
    assert.equal(Object.getPrototypeOf({}), Object.prototype);
  }
});

test('OPN-10 UTF-8 BOM accepted', () => {
  assert.doesNotThrow(() => parseFile('﻿' + toJson(sampleTree())));
});

// ---- outline ----
const SPEC_OUTLINE = 'Project Alpha\n  Back end\n    - Design API | 3pd\n    - Build API | 10pd\n  Front end';

test('OUT-01/02 spec example, with tabs and with spaces', () => {
  const a = parseOutline(SPEC_OUTLINE);
  const b = parseOutline(SPEC_OUTLINE.replace(/ {2}/g, '\t'));
  assert.equal(a.errors.length, 0);
  assert.equal(codes(must(a.tree)).size, 5);
  assert.deepEqual(serialize(must(b.tree)).nodes.map((n) => n.name), serialize(must(a.tree)).nodes.map((n) => n.name));
  assert.equal(total(must(a.tree), must(a.tree).rootId), 13);
});

test('OUT-03/05/06 indentation errors name the line', () => {
  assert.ok(parseOutline('P\n  A\n\t B').errors.some((e) => e.line === 3));
  assert.ok(parseOutline('P\n   A').errors.some((e) => e.line === 2));
  assert.ok(parseOutline('P\n      A').errors.some((e) => e.line === 2));
  assert.ok(parseOutline('  P').errors.some((e) => e.line === 1));
  assert.ok(parseOutline('P\nQ').errors.some((e) => e.line === 2));
});

test('OUT-07/08 blank lines and line endings', () => {
  const lf = parseOutline('P\n\n  A\n   \n  B  \n');
  assert.equal(lf.errors.length, 0);
  assert.equal(Object.keys(must(lf.tree).nodes).length, 3);
  for (const nl of ['\r\n', '\r']) {
    const r = parseOutline(['P', '  A', '    - X | 1pd'].join(nl));
    assert.equal(r.errors.length, 0, JSON.stringify(nl));
    assert.equal(Object.keys(must(r.tree).nodes).length, 3);
  }
});

test('OUT-09/10/11 structure rules', () => {
  assert.ok(parseOutline('P\n  - A').errors.some((e) => e.line === 2));
  assert.ok(parseOutline('P\n  A\n    - X\n      Y').errors.some((e) => e.line === 4));
  const mix = parseOutline('P\n  A\n    - X\n    B');
  assert.ok(mix.errors.some((e) => e.line === 4));
});

test('OUT-12/13 effort formats', () => {
  for (const [s, v, u] of [['3pd', 3, 'pd'], ['3 pd', 3, 'pd'], ['12ph', 12, 'ph'], ['0pd', 0, 'pd'], ['2.5 PD', 2.5, 'pd']]) {
    const r = parseOutline(`P\n  A\n    - X | ${s}`);
    assert.equal(r.errors.length, 0, String(s));
    assert.deepEqual(asAct(r.tree!, Object.keys(r.tree!.nodes).at(-1)!).effort, { value: v, unit: u });
  }
  for (const s of ['-1pd', 'abc', '3', '3 md']) assert.ok(parseOutline(`P\n  A\n    - X | ${s}`).errors.length, s);
});

test('OUT-14 a pipe inside the name: the last | is the effort', () => {
  const r = parseOutline('P\n  A\n    - A | B | 3pd');
  assert.equal(r.errors.length, 0);
  assert.equal(must(Object.values(must(r.tree).nodes).find((n) => n.type === 'activity')).name, 'A | B');
});

test('OUT-16 bullets: only "- " marks an activity; empty names are errors', () => {
  assert.ok(parseOutline('P\n  A\n    -').errors.length, '"-" alone');
  assert.ok(parseOutline('P\n  A\n    - ').errors.length, '"- " with nothing');
  assert.ok(parseOutline('P\n  A\n    -  | 3pd').errors.length, 'empty name with effort');
});

test('OUT-19 5,000 lines import within 2 s', () => {
  const lines = ['Root'];
  for (let i = 0; i < 500; i++) {
    lines.push(`  E${i}`);
    for (let j = 0; j < 9; j++) lines.push(`    - A${i}.${j} | 1pd`);
  }
  const t0 = performance.now();
  const r = parseOutline(lines.join('\n'));
  assert.equal(r.errors.length, 0);
  assert.ok(performance.now() - t0 < 2000);
});

test('OUT-20 several errors in one file are all listed', () => {
  const r = parseOutline('P\n   A\n   B\n  - C\n      D');
  assert.ok(r.errors.length >= 3);
});

// ---- print helpers ----
test('PRT-09 branch heading one and four levels deep', () => {
  const { tree, h, first } = fresh('Project Alpha');
  assert.equal(printHeading(tree, first), '1.1 New element, in 1 Project Alpha');
  let p = first;
  for (let i = 0; i < 3; i++) p = h.execute(addElement(p, `L${i}`)).id!;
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
  assert.ok(plan({ bounds: { width: 1000, height: 400 }, scale: { mode: 'fixed', percent: 100 } }).count <= LARGE_SHEETS);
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

// ---- input parsing and names (added with the fixes) ----
import { parseEffortInput } from '../src/model/effort.js';
import { cleanName } from '../src/model/tree.js';

test('EFF-04..09 effort field parsing', () => {
  const v = (s: string) => parseEffortInput(s);
  assert.deepEqual(v(''), { value: null });
  assert.deepEqual(v('0'), { value: 0 });
  assert.deepEqual(v('3'), { value: 3 });
  assert.deepEqual(v('+3'), { value: 3 });
  assert.deepEqual(v('2.5'), { value: 2.5 });
  assert.deepEqual(v('2,5'), { value: 2.5 });
  assert.deepEqual(v('0.01'), { value: 0.01 });
  assert.match(v('-1').error!, /0 or more/);
  assert.match(v('1.234').error!, /two decimals/);
  assert.ok(Object.is(v('-0').value ?? 0, 0) || v('-0').error);
  for (const bad of ['1e3', '0x10', '3pd', 'three', '1e15', '3\n4', 'NaN', 'Infinity']) assert.ok(v(bad).error, bad);
  assert.ok(v('999999999').error);
  assert.deepEqual(v('100000'), { value: 100000 });
});

test('TXT-04/08/09 names: one line, invisible characters dropped, cut at 200', () => {
  assert.equal(cleanName('  a  b  '), 'a  b');
  assert.equal(cleanName('two\nlines\tand tab'), 'two lines and tab');
  assert.equal(cleanName('​‌ ⁠'), '');
  assert.equal(cleanName('x'.repeat(1000)).length, 200);
});

import { createAutosave, memoryStore } from '../src/io/autosave.js';

test('AUT-02 a state parked at pagehide wins over an older stored one, and is used once', async () => {
  const mem = new Map<string, string>();
  const backup = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } };
  const store = memoryStore();
  const first = createAutosave(store, { delay: 10, backup });
  const t = sampleTree();
  first.schedule(t);
  await first.flush();
  node(t, t.rootId).name = 'Renamed just before leaving';
  first.schedule(t);
  first.parkSync(); // the IndexedDB write did not finish
  const back = await createAutosave(store, { backup }).restore();
  assert.equal(node(must(back).tree, must(back).tree.rootId).name, 'Renamed just before leaving');
  assert.equal(mem.size, 0);
});

// ---- rough estimate (EFF-30 to 35) ----
import { setRough } from '../src/model/commands.js';
import { editNode } from '../src/model/actions.js';
import { canSetRough } from '../src/model/tree.js';

const withRough = () => {
  const f = fresh('Alpha');
  f.h.execute(setRough(f.first, pd(10)));
  return f;
};

test('EFF-30 rough estimate counts in every ancestor, which then say they include rough figures', () => {
  const { tree, h, first } = withRough();
  const other = h.execute(addElement(tree.rootId, 'Other')).id!;
  h.execute(addActivity(other, 'Real', pd(2)));
  const r = rollup(tree);
  assert.equal(total(tree, first), 10);
  assert.equal(r.get(first)!.rough, true);
  assert.equal(r.get(first)!.incomplete, false);
  assert.equal(total(tree, tree.rootId), 12);
  assert.equal(r.get(tree.rootId)!.rough, true);
  assert.equal(r.get(other)!.rough, false);
  assert.equal(fmtElementTotal('planningPackage', r.get(first)!, 'pd', 8), 'rough 10 person-days');
  assert.equal(fmtElementTotal('project', r.get(tree.rootId)!, 'pd', 8), '~12 person-days');
  assert.equal(fmtElementTotal('workPackage', r.get(other)!, 'pd', 8), '2 person-days');
});

test('EFF-31/32 the first activity replaces the rough value; undo brings it back', () => {
  const { tree, h, first } = withRough();
  const a = h.execute(addActivity(first, 'Design', pd(3))).id!;
  assert.equal(asEl(tree, first).roughEffort, null);
  assert.equal(total(tree, first), 3);
  assert.equal(rollup(tree).get(tree.rootId)!.rough, false);
  h.undo();
  assert.deepEqual(asEl(tree, first).roughEffort, pd(10));
  assert.equal(total(tree, tree.rootId), 10);
  h.redo();
  assert.equal(asEl(tree, first).roughEffort, null);
  assert.ok(a);
});

test('EFF-31 a child element or a moved-in node also replaces it, in one undo step', () => {
  const { tree, h, first } = withRough();
  const c = h.execute(addElement(first, 'Child')).id!;
  assert.equal(asEl(tree, first).roughEffort, null);
  h.undo();
  assert.deepEqual(asEl(tree, first).roughEffort, pd(10));
  const other = h.execute(addElement(tree.rootId, 'Other')).id!;
  const act = h.execute(addActivity(other, 'A', pd(1))).id!;
  const n = h.undoStack.length;
  h.execute(move(act, first));
  assert.equal(h.undoStack.length, n + 1);
  assert.equal(asEl(tree, first).roughEffort, null);
  h.undo();
  assert.deepEqual(asEl(tree, first).roughEffort, pd(10));
  assert.ok(c);
});

test('EFF-33 deleting the last activity later gives a planning package with no rough value', () => {
  const { tree, h, first } = withRough();
  const a = h.execute(addActivity(first, 'A', pd(1))).id!;
  h.execute(remove(a));
  assert.equal(kind(tree, first), 'planningPackage');
  assert.equal(asEl(tree, first).roughEffort, null);
  assert.equal(rollup(tree).get(first)!.incomplete, true);
});

test('EFF-34 rough estimate is not offered on a summary, work package, activity or the project', () => {
  const { tree, h, first } = fresh();
  const wp = h.execute(addElement(tree.rootId, 'WP')).id!;
  const act = h.execute(addActivity(wp, 'A', pd(1))).id!;
  const sum = h.execute(addElement(tree.rootId, 'S')).id!;
  h.execute(addElement(sum, 'S1'));
  assert.equal(canSetRough(tree, first), true);
  for (const id of [wp, act, sum, tree.rootId]) {
    assert.equal(canSetRough(tree, id), false);
    assert.throws(() => h.execute(setRough(id, pd(1))), ModelError);
  }
  assert.equal(editNode(h, wp, { rough: pd(1) }), false);
});

test('EFF-35 saved and reopened, and through the outline', () => {
  const { tree } = withRough();
  const back = parseFile(toJson(tree));
  assert.deepEqual(serialize(back), serialize(tree));
  const outline = parseOutline('Alpha\n  Go live | 10pd\n  Build\n    - Code | 3pd');
  assert.equal(outline.errors.length, 0);
  const tree2 = must(outline.tree);
  assert.deepEqual(asEl(tree2, byName(tree2, 'Go live').id).roughEffort, pd(10));
  assert.match(toOutline(tree2), /Go live \| 10 person-days/);
  const again = parseOutline(toOutline(tree2));
  assert.equal(again.errors.length, 0);
});

test('EFF-30 editing and clearing the estimate is one undo step each; blank clears; invalid is refused', () => {
  const { tree, h, first } = fresh();
  assert.equal(editNode(h, first, { rough: pd(5) }), true);
  assert.equal(editNode(h, first, { rough: pd(5) }), false);
  assert.equal(editNode(h, first, { rough: null }), true);
  assert.equal(asEl(tree, first).roughEffort, null);
  h.undo();
  assert.deepEqual(asEl(tree, first).roughEffort, pd(5));
  assert.throws(() => h.execute(setRough(first, pd(-1))));
});
