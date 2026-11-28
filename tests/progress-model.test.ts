// Progress plan, step 1: the model and its commands (actual and remaining effort, the view). Undo is exact.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ModelError, setView } from '../src/model/tree.js';
import { clearProgress, markDone, reopen, setProgress } from '../src/model/edit-commands/progress-commands.js';
import { remove } from '../src/model/edit-commands/commands.js';
import { asAct, sample } from './helpers.js';

const pd = (value: number) => ({ value, unit: 'pd' as const });

test('PRG-model a new activity carries no progress, and the view starts as plan', () => {
  const { tree, a1 } = sample();
  assert.equal(asAct(tree, a1).actual ?? null, null);
  assert.equal(asAct(tree, a1).remaining ?? null, null);
  assert.equal(tree.view, 'plan');
  setView(tree, 'progress');
  assert.equal(tree.view, 'progress');
});

test('PRG-model set progress changes only the keys given, and undo restores them exactly', () => {
  const { tree, h, a1 } = sample();
  h.execute(setProgress(a1, { actual: pd(1) }));
  h.execute(setProgress(a1, { remaining: pd(2) }));
  assert.deepEqual([asAct(tree, a1).actual, asAct(tree, a1).remaining], [pd(1), pd(2)]);
  h.execute(setProgress(a1, { remaining: null })); // back to derived
  assert.equal(asAct(tree, a1).remaining, null);
  assert.deepEqual(asAct(tree, a1).actual, pd(1));
  h.undo();
  assert.deepEqual(asAct(tree, a1).remaining, pd(2));
  h.undo();
  h.undo();
  assert.equal(asAct(tree, a1).actual ?? null, null);
  assert.equal(asAct(tree, a1).remaining ?? null, null);
});

test('PRG-model invalid progress is refused and leaves the node as it was', () => {
  const { tree, h, a1 } = sample();
  for (const bad of [{ value: -1, unit: 'pd' }, { value: NaN, unit: 'pd' }, { value: 1, unit: 'weeks' }, 3, 'x']) {
    assert.throws(() => h.execute(setProgress(a1, { actual: bad as never })), ModelError);
  }
  assert.equal(asAct(tree, a1).actual ?? null, null);
  assert.equal(h.canUndo, true); // only the sample's own steps
  const steps = h.undoStack.length;
  assert.throws(() => h.execute(setProgress(a1, { actual: { value: -1, unit: 'pd' } })), ModelError);
  assert.equal(h.undoStack.length, steps);
});

test('PRG-model only activities carry progress', () => {
  const { h, a, b1 } = sample();
  for (const id of [a, b1]) {
    assert.throws(() => h.execute(setProgress(id, { actual: pd(1) })), ModelError);
    assert.throws(() => h.execute(reopen(id)), ModelError);
    assert.throws(() => h.execute(clearProgress(id)), ModelError);
  }
});

test('PRG-06 mark done with nothing recorded sets actual to the planned effort; one undo restores both', () => {
  const { tree, h, a1 } = sample(); // planned 3 pd
  h.execute(markDone(a1));
  assert.deepEqual(asAct(tree, a1).actual, pd(3));
  assert.deepEqual(asAct(tree, a1).remaining, pd(0));
  h.undo();
  assert.equal(asAct(tree, a1).actual ?? null, null);
  assert.equal(asAct(tree, a1).remaining ?? null, null);
});

test('PRG-model mark done keeps a recorded actual, and works without a planned effort', () => {
  const { tree, h, a1, a2 } = sample();
  h.execute(setProgress(a1, { actual: pd(5) }));
  h.execute(markDone(a1));
  assert.deepEqual(asAct(tree, a1).actual, pd(5)); // not overwritten by the plan
  h.execute(setProgress(a2, { actual: null }));
  const planless = asAct(tree, a2);
  planless.effort = null;
  h.execute(markDone(a2));
  assert.equal(planless.actual ?? null, null);
  assert.deepEqual(planless.remaining, { value: 0, unit: tree.settings.displayUnit });
});

test('PRG-08 reopen sets remaining back to derived; clear removes both values', () => {
  const { tree, h, a1 } = sample();
  h.execute(markDone(a1));
  h.execute(reopen(a1));
  assert.equal(asAct(tree, a1).remaining, null);
  assert.deepEqual(asAct(tree, a1).actual, pd(3));
  h.execute(clearProgress(a1));
  assert.equal(asAct(tree, a1).actual, null);
  h.undo();
  assert.deepEqual(asAct(tree, a1).actual, pd(3));
});

test('PRG-07 mark done on a package marks every activity below, in one undo step', () => {
  const { tree, h, a, a1, a2 } = sample();
  h.execute(setProgress(a1, { actual: pd(1), remaining: pd(2) }));
  const steps = h.undoStack.length;
  h.execute(markDone(a));
  assert.equal(h.undoStack.length, steps + 1);
  assert.equal(asAct(tree, a1).remaining?.value, 0);
  assert.equal(asAct(tree, a2).remaining?.value, 0);
  assert.deepEqual(asAct(tree, a2).actual, { value: 12, unit: 'ph' });
  h.undo();
  assert.deepEqual([asAct(tree, a1).actual, asAct(tree, a1).remaining], [pd(1), pd(2)]);
  assert.equal(asAct(tree, a2).remaining ?? null, null);
  assert.equal(asAct(tree, a2).actual ?? null, null);
});

test('PRG-model mark done on a package without activities is refused', () => {
  const { h, b } = sample();
  assert.throws(() => h.execute(markDone(b)), ModelError);
});

test('PRG-model deleting an activity with progress and undoing it brings the progress back', () => {
  const { tree, h, a1 } = sample();
  h.execute(setProgress(a1, { actual: pd(2), remaining: pd(1) }));
  h.execute(remove(a1));
  h.undo();
  assert.deepEqual([asAct(tree, a1).actual, asAct(tree, a1).remaining], [pd(2), pd(1)]);
});

test('PRG-05 editing a node sets the name, the plan and the progress in one undo step', async () => {
  const { editNode, subtreeSummary } = await import('../src/model/edit-commands/actions.js');
  const { tree, h, a, a1 } = sample();
  const steps = h.undoStack.length;
  assert.equal(editNode(h, a1, { name: 'Design it', effort: pd(4), actual: pd(1), remaining: pd(2) }), true);
  assert.equal(h.undoStack.length, steps + 1);
  assert.equal(asAct(tree, a1).name, 'Design it');
  assert.deepEqual([asAct(tree, a1).effort, asAct(tree, a1).actual, asAct(tree, a1).remaining], [pd(4), pd(1), pd(2)]);
  assert.equal(subtreeSummary(tree, a).recorded, 8); // 1 pd at 8 hours a day
  assert.equal(editNode(h, a1, { actual: pd(1), remaining: pd(2) }), false); // nothing changed, no step
  h.undo();
  assert.deepEqual([asAct(tree, a1).name, asAct(tree, a1).actual ?? null], ['Design', null]);
});
