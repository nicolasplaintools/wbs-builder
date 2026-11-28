import test from 'node:test';
import assert from 'node:assert/strict';
import {
  History, addActivity, addElement, move, remove, rename, setEffort, setSettings,
} from '../src/model/edit-commands/commands.js';
import { codes } from '../src/model/numbering.js';
import { rollup, toUnit } from '../src/model/calc/rollup.js';
import { ModelError, createTree, kind, level, canAddActivity, canAddElement, type Tree } from '../src/model/tree.js';
import { asAct, asEl, nodesOf, sample } from './helpers.js';

const hours = (t: Tree, id: string): number => rollup(t).get(id)!.hours;
const snapshot = (t: Tree): string => JSON.stringify([Object.entries(t.nodes).sort(([x], [y]) => x.localeCompare(y)),
  t.settings]);

test('derived kinds follow content and update after edits and undo', () => {
  const { tree, h, root, a, b, b1 } = sample();
  assert.equal(kind(tree, root), 'project');
  assert.equal(kind(tree, a), 'workPackage');
  assert.equal(kind(tree, b), 'summary');
  assert.equal(kind(tree, b1), 'planningPackage');
  h.execute(addActivity(b1, 'Plan'));
  assert.equal(kind(tree, b1), 'workPackage');
  h.undo();
  assert.equal(kind(tree, b1), 'planningPackage');
  h.execute(remove(b1));
  assert.equal(kind(tree, b), 'planningPackage');
  h.undo();
  assert.equal(kind(tree, b), 'summary');
  assert.equal(level(tree, b1), 3);
});

test('roll-up: 3 pd + 12 ph at 8 h/day = 36 h, through add, edit, delete, move and undo', () => {
  const { tree, h, root, a, b, b1, a1, a2 } = sample();
  assert.equal(hours(tree, a), 36);
  assert.equal(hours(tree, root), 36);
  h.execute(setEffort(a2, { value: 2, unit: 'pd' }));
  assert.equal(hours(tree, root), 40);
  h.execute(move(a2, b1));
  assert.equal(hours(tree, a), 24);
  assert.equal(hours(tree, b), 16);
  assert.equal(hours(tree, root), 40);
  h.execute(remove(a1));
  assert.equal(hours(tree, root), 16);
  h.undo(); h.undo(); h.undo();
  assert.equal(hours(tree, root), 36);
  assert.equal(hours(tree, a), 36);
});

test('every parent total equals the sum of its children', () => {
  const { tree, h, b, b1 } = sample();
  h.execute(addActivity(b1, 'Extra', { value: 1.5, unit: 'pd' }));
  h.execute(addElement(b, 'B2'));
  const r = rollup(tree);
  for (const n of nodesOf(tree)) {
    if (n.type === 'element' && n.children.length) {
      assert.equal(r.get(n.id)!.hours, n.children.reduce((s, c) => s + r.get(c)!.hours, 0));
    }
  }
});

test('hours per day setting converts display, effort is stored as entered', () => {
  const { tree, h, a, a1 } = sample();
  h.execute(setSettings({ hoursPerDay: 6 }));
  assert.equal(asAct(tree, a1).effort?.value, 3);
  assert.equal(hours(tree, a), 3 * 6 + 12);
  assert.equal(toUnit(hours(tree, a), 'pd', 6), 5);
  assert.equal(toUnit(30, 'pd', 8), 3.75);
  assert.throws(() => h.execute(setSettings({ hoursPerDay: 0 })), ModelError);
});

test('a planning package has no effort until it gets activities', () => {
  const { tree, h, root, b1 } = sample();
  assert.equal(hours(tree, root), 36);
  assert.equal(hours(tree, b1), 0);
  // no activities yet: the package and everything above it are marked incomplete
  assert.equal(rollup(tree).get(b1)!.incomplete, true);
  assert.equal(rollup(tree).get(root)!.incomplete, true);
  h.execute(addActivity(b1, 'First', { value: 1, unit: 'pd' }));
  assert.equal(hours(tree, root), 36 + 8);
  assert.equal(rollup(tree).get(b1)!.incomplete, false);
  assert.equal(rollup(tree).get(root)!.incomplete, false);
});

test('a fresh project\'s placeholder package is marked incomplete', () => {
  const tree = createTree('P');
  const only = asEl(tree, tree.rootId).children[0];
  assert.equal(rollup(tree).get(only)!.incomplete, true);
});

test('an activity without estimate counts as 0 and marks ancestors incomplete', () => {
  const { tree, h, root, a, b, b1 } = sample();
  h.execute(addActivity(b1, 'Estimated', { value: 1, unit: 'pd' }));
  assert.equal(rollup(tree).get(root)!.incomplete, false);
  const id = h.execute(addActivity(a, 'No estimate')).id!;
  const r = rollup(tree);
  assert.equal(r.get(id)!.hours, 0);
  assert.equal(r.get(a)!.incomplete, true);
  assert.equal(r.get(root)!.incomplete, true);
  assert.equal(r.get(b)!.incomplete, false);
});

test('numbering is contiguous and correct after moves and reorders', () => {
  const { tree, h, root, a, b, b1, a1, a2 } = sample();
  let c = codes(tree);
  assert.equal(c.get(root), '1');
  assert.equal(c.get(a), '1.1');
  assert.equal(c.get(b), '1.2');
  assert.equal(c.get(b1), '1.2.1');
  assert.equal(c.get(a1), '1.1-A1');
  assert.equal(c.get(a2), '1.1-A2');
  h.execute(move(b, root, 0)); // reorder: B first
  c = codes(tree);
  assert.equal(c.get(b), '1.1');
  assert.equal(c.get(a), '1.2');
  assert.equal(c.get(a1), '1.2-A1');
  h.execute(move(a2, b1));
  c = codes(tree);
  assert.equal(c.get(a2), '1.1.1-A1');
  assert.equal(c.get(a1), '1.2-A1');
  h.execute(remove(a1));
  assert.equal(codes(tree).get(asEl(tree, a).children[0] ?? a), '1.2');
});

test('invalid moves are refused and leave the tree unchanged', () => {
  const { tree, h, root, a, b, b1, a1 } = sample();
  const before = snapshot(tree);
  const bad = [
    move(b, b1),   // into its own subtree
    move(b, b),    // onto itself
    move(b1, a1),  // onto an activity
    move(root, a), // moving the root
    move(b1, a),   // element onto a work package
    move(a1, b),   // activity onto a summary element
    move(a1, root), // activity onto the project
  ];
  for (const cmd of bad) {
    assert.throws(() => h.execute(cmd), ModelError);
  }
  assert.equal(snapshot(tree), before);
  assert.equal(h.undoStack.length, 4); // refused commands are not recorded
});

test('moving an activity onto a planning package turns it into a work package', () => {
  const { tree, h, b1, a1 } = sample();
  h.execute(move(a1, b1));
  assert.equal(kind(tree, b1), 'workPackage');
});

test('mixing rule: elements and activities never share a parent', () => {
  const { tree, h, root, a, b, b1 } = sample();
  assert.equal(canAddActivity(tree, b), false);
  assert.equal(canAddElement(tree, a), false);
  assert.equal(canAddActivity(tree, root), false);
  assert.equal(canAddElement(tree, b1), true);
  assert.equal(canAddActivity(tree, b1), true);
  assert.throws(() => h.execute(addActivity(b, 'x')), ModelError);
  assert.throws(() => h.execute(addElement(a, 'x')), ModelError);
  assert.throws(() => h.execute(addActivity(root, 'x')), ModelError);
});

test('names are required and trimmed; the root cannot be deleted', () => {
  const { tree, h, root, a } = sample();
  assert.throws(() => h.execute(rename(a, '   ')), ModelError);
  h.execute(rename(a, '  Back end '));
  assert.equal(tree.nodes[a]!.name, 'Back end');
  assert.throws(() => h.execute(remove(root)), ModelError);
});

test('history: undo/redo restore exact state, new edits clear redo, limit is enforced', () => {
  const { tree, h, root, a, a1 } = sample();
  const s0 = snapshot(tree);
  h.execute(rename(a, 'X'));
  h.execute(remove(a));
  h.undo(); h.undo();
  assert.equal(snapshot(tree), s0);
  h.redo(); h.redo();
  assert.equal(tree.nodes[a], undefined);
  assert.equal(tree.nodes[a1], undefined);
  h.undo();
  h.execute(rename(a, 'Y'));
  assert.equal(h.canRedo, false);

  const small = new History(tree, { limit: 3 });
  for (let i = 0; i < 10; i++) {
    small.execute(addElement(root, `E${i}`));
  }
  assert.equal(small.undoStack.length, 3);
  const big = new History(tree);
  for (let i = 0; i < 120; i++) {
    big.execute(addElement(root, `F${i}`));
  }
  let n = 0;
  while (big.undo()) {
    n++;
  }
  assert.ok(n >= 100);
});
