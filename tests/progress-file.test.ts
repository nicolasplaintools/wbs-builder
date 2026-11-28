// Progress plan, step 3: the file keeps progress, plan-only files stay as they were, bad hand edits are dropped.
import test from 'node:test';
import assert from 'node:assert/strict';
import { markDone, setProgress } from '../src/model/edit-commands/progress-commands.js';
import { setView } from '../src/model/tree.js';
import { parseFile, parseFileChecked, serialize, toJson } from '../src/files/formats/file.js';
import { asAct, sample } from './helpers.js';

const pd = (value: number) => ({ value, unit: 'pd' as const });

test('PRG-12 a plan-only project writes no progress fields and no view', () => {
  const { tree } = sample();
  const text = toJson(tree);
  assert.ok(!/actual|remaining|"view"/.test(text), text);
  assert.equal(toJson(parseFile(text)), text); // open, save: identical
});

test('PRG-12 an old file without progress opens with nothing recorded and the plan view', () => {
  const { tree, a1 } = sample();
  const back = parseFileChecked(toJson(tree));
  assert.deepEqual(back.warnings, []);
  assert.equal(back.tree.view, 'plan');
  assert.equal(asAct(back.tree, a1).actual ?? null, null);
  assert.equal(asAct(back.tree, a1).remaining ?? null, null);
});

test('PRG-model progress and the view survive save and open, exactly', () => {
  const { tree, h, a1, a2 } = sample();
  h.execute(setProgress(a1, { actual: pd(1.25), remaining: pd(2) }));
  h.execute(markDone(a2));
  setView(tree, 'progress');
  const back = parseFile(toJson(tree));
  assert.equal(back.view, 'progress');
  assert.deepEqual(serialize(back), serialize(tree));
  assert.deepEqual([asAct(back, a1).actual, asAct(back, a1).remaining], [pd(1.25), pd(2)]);
  assert.deepEqual(asAct(back, a2).remaining, { value: 0, unit: 'ph' });
  // only recorded values are written
  const file = serialize(tree);
  const written = file.nodes.filter((n) => 'actual' in n || 'remaining' in n).map((n) => n.id);
  assert.deepEqual(written.toSorted(), [a1, a2].toSorted());
});

test('PRG-14 invalid hand-edited progress is dropped with one warning that lists the codes', () => {
  const { tree, a1, a2 } = sample();
  const file = JSON.parse(toJson(tree)) as { nodes: Record<string, unknown>[] };
  const edit = (id: string, patch: Record<string, unknown>) =>
    Object.assign(file.nodes.find((n) => n['id'] === id)!, patch);
  edit(a1, { actual: pd(2), remaining: { value: -3, unit: 'pd' } }); // the valid half is kept
  edit(a2, { actual: 'abc', remaining: { value: '3', unit: 'ph' } });
  const { tree: back, warnings } = parseFileChecked(file);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /1\.1-A1/);
  assert.match(warnings[0], /1\.1-A2/);
  assert.deepEqual(asAct(back, a1).actual, pd(2));
  assert.equal(asAct(back, a1).remaining ?? null, null);
  assert.equal(asAct(back, a2).actual ?? null, null);
  assert.equal(asAct(back, a2).remaining ?? null, null);
  // non-finite numbers cannot be written in JSON but can arrive as an object
  const odd = parseFileChecked({ ...file, nodes: file.nodes.map((n) => (n['id'] === a1
    ? { ...n, actual: { value: NaN, unit: 'pd' }, remaining: { value: Infinity, unit: 'pd' } } : n)) });
  assert.equal(odd.warnings.length, 1);
  assert.equal(asAct(odd.tree, a1).actual ?? null, null);
});

test('PRG-14 progress on a package is ignored, an unknown view falls back to plan', () => {
  const { tree, a, a1 } = sample();
  const file = JSON.parse(toJson(tree)) as { project: Record<string, unknown>; nodes: Record<string, unknown>[] };
  Object.assign(file.nodes.find((n) => n['id'] === a)!, { actual: pd(5), remaining: pd(1) });
  file.project['view'] = 'gantt';
  const { tree: back, warnings } = parseFileChecked(file);
  assert.deepEqual(warnings, []);
  assert.equal(back.view, 'plan');
  assert.ok(!('actual' in back.nodes[a]!));
  assert.equal(asAct(back, a1).actual ?? null, null);
  assert.ok(!/actual|remaining/.test(toJson(back)));
});
