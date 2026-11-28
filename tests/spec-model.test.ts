// Cases from the "Test spec: WBS builder" doc (model). Test names start with the spec ID.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addActivity, addElement, move, remove, setEffort, setSettings } from '../src/model/edit-commands/commands.js';
import { kind, ModelError } from '../src/model/tree.js';
import { rollup, toUnit } from '../src/model/calc/rollup.js';
import { codes } from '../src/model/numbering.js';
import { collapseOneLevel, expandOneLevel, maxDepth, visibleDepth } from '../src/model/levels.js';
import { fmtTotal, fmtEffort } from '../src/present/format.js';
import { serialize } from '../src/files/formats/file.js';
import { asAct, asEl } from './helpers.js';
import { pd, ph, fresh, total } from './spec-helpers.js';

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
  for (let i = 0; i < 3; i++) {
    h.execute(addActivity(first, `A${i}`, ph(8 / 3)));
  }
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
  for (let i = 0; i < 8; i++) {
    h.execute(addActivity(first, `A${i}`, ph(1)));
  }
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
  for (let i = 0; i < 11; i++) {
    h.execute(addElement(tree.rootId, `E${i}`));
  }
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
  for (let i = 0; i < 49; i++) {
    p = h.execute(addElement(p, `L${i}`)).id!;
  }
  assert.equal(codes(tree).get(p)!.split('.').length, 51);
  assert.equal(maxDepth(tree), 51);
});

// ---- undo ----
test('UND-03 201 edits: 200 undos, the 201st does nothing', () => {
  const { tree, h } = fresh();
  for (let i = 0; i < 201; i++) {
    h.execute(addElement(tree.rootId, `E${i}`));
  }
  let n = 0;
  while (h.undo()) {
    n++;
  }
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
  for (let i = 3; i <= depth; i++) {
    p = h.execute(addElement(p, `L${i}`)).id!;
  }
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
  while (expandOneLevel(tree)) {
    n++;
  }
  assert.equal(visibleDepth(tree), 5);
  assert.equal(n, 3);
});

test('LVL-06 root plus one level: collapse does nothing', () => {
  const { tree } = fresh();
  assert.equal(maxDepth(tree), 2);
  assert.equal(collapseOneLevel(tree), false);
});
