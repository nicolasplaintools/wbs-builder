// Cases from the "Test spec: WBS builder" doc (input). Test names start with the spec ID.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addActivity, addElement, move, remove, setRough } from '../src/model/edit-commands/commands.js';
import { kind, node, ModelError, cleanName, canSetRough } from '../src/model/tree.js';
import { rollup } from '../src/model/calc/rollup.js';
import { fmtElementTotal } from '../src/present/format.js';
import { parseFile, serialize, toJson } from '../src/files/formats/file.js';
import { parseOutline, toOutline } from '../src/files/formats/outline.js';
import { asEl, byName, must } from './helpers.js';
import { parseEffortInput } from '../src/model/calc/effort.js';
import { createAutosave, memoryStore } from '../src/files/storage/autosave.js';
import { editNode } from '../src/model/edit-commands/actions.js';
import { pd, fresh, total, sampleTree } from './spec-helpers.js';

// ---- input parsing and names (added with the fixes) ----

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
  for (const bad of ['1e3', '0x10', '3pd', 'three', '1e15', '3\n4', 'NaN', 'Infinity']) {
    assert.ok(v(bad).error, bad);
  }
  assert.ok(v('999999999').error);
  assert.deepEqual(v('100000'), { value: 100000 });
});

test('TXT-04/08/09 names: one line, invisible characters dropped, cut at 200', () => {
  assert.equal(cleanName('  a  b  '), 'a  b');
  assert.equal(cleanName('two\nlines\tand tab'), 'two lines and tab');
  assert.equal(cleanName('​‌ ⁠'), '');
  assert.equal(cleanName('x'.repeat(1000)).length, 200);
});


test('AUT-02 a state parked at pagehide wins over an older stored one, and is used once', async () => {
  const mem = new Map<string, string>();
  const backup = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => {
    mem.set(k, v);
  },
  removeItem: (k: string) => {
    mem.delete(k);
  } };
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
