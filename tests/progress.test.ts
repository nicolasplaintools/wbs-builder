// Progress plan, step 2: the maths (section 3 of the plan), PRG-01 to PRG-04 and INV-13 to INV-16.
import test from 'node:test';
import assert from 'node:assert/strict';
import { History, addActivity, addElement, setRough, setSettings } from '../src/model/edit-commands/commands.js';
import { markDone, setProgress } from '../src/model/edit-commands/progress-commands.js';
import { activityProgress, progressOf } from '../src/model/calc/progress.js';
import { createTree, node, subtreeIds, type ActivityNode, type Effort, type Tree } from '../src/model/tree.js';
import { mulberry32, sample } from './helpers.js';

const pd = (value: number): Effort => ({ value, unit: 'pd' });
const act = (planned: number | null, actual?: number | null, remaining?: number | null): ActivityNode => ({
  id: 'x', type: 'activity', name: 'x', effort: planned === null ? null : pd(planned),
  actual: actual == null ? null : pd(actual), remaining: remaining == null ? null : pd(remaining),
});
const HPD = 8;
const days = (hours: number) => hours / HPD;

test('PRG-01 per-activity values and status follow the table in section 3', () => {
  // [planned, actual, remaining] -> [A, R, F, percent, status]
  const rows: [number | null, number | null, number | null, [number, number, number, number, string]][] = [
    [5, null, null, [0, 5, 5, 0, 'notStarted']],
    [5, 0, null, [0, 5, 5, 0, 'notStarted']],
    [5, 3, null, [3, 2, 5, 60, 'inProgress']],
    [5, 3, 4, [3, 4, 7, 42, 'inProgress']], // the plan's example: 3 spent, 4 needed, forecast 7
    [5, 5, null, [5, 0, 5, 99, 'needsEstimate']], // spent as much as planned, nobody said it is finished
    [5, 6, null, [6, 0, 6, 99, 'needsEstimate']],
    [5, 6, 0, [6, 0, 6, 100, 'done']],
    [null, 2, null, [2, 0, 2, 99, 'needsEstimate']], // unplanned work
    [null, null, null, [0, 0, 0, 0, 'notStarted']],
    [5, null, 4, [0, 4, 4, 0, 'notStarted']], // a re-estimate before work starts
    [5, null, 0, [0, 0, 0, 100, 'done']], // cancelled: done with nothing recorded
    [5, 0, 0, [0, 0, 0, 100, 'done']],
    [0, 0, null, [0, 0, 0, 0, 'notStarted']],
  ];
  for (const [p, a, r, [A, R, F, pct, status]] of rows) {
    const got = activityProgress(act(p, a, r), HPD);
    const where = `P ${p} A ${a} R ${r}`;
    assert.deepEqual([days(got.actual), days(got.remaining), days(got.forecast), got.percent, got.status],
      [A, R, F, pct, status], where);
    assert.equal(got.needsEstimate, status === 'needsEstimate', where);
  }
});

test('PRG-01 the unit of each value is honoured (hours and days mix)', () => {
  const n = act(1, 0.5);
  n.effort = { value: 8, unit: 'ph' }; // 1 pd
  n.actual = { value: 4, unit: 'ph' };
  const got = activityProgress(n, HPD);
  assert.deepEqual([got.planned, got.actual, got.remaining], [8, 4, 4]);
});

test('PRG-03 percentages round down: 99.6 of 100 shows 99', () => {
  const got = activityProgress(act(100, 99.6, 0.4), HPD);
  assert.equal(got.percent, 99);
  assert.equal(activityProgress(act(100, 100, 0), HPD).percent, 100);
  assert.equal(activityProgress(act(1, 0.29, 0.71), HPD).percent, 29); // not 28 through 0.29 * 100 = 28.999…
});

function project() {
  const tree = createTree('P');
  const h = new History(tree);
  const wp = (name: string) => h.execute(addElement(tree.rootId, name)).id!;
  return { tree, h, wp, first: (tree.nodes[tree.rootId] as { children: string[] }).children[0] };
}

test('PRG-04 roll-up is weighted by effort, not an average of percentages', () => {
  const { tree, h, wp, first } = project();
  const a = wp('A');
  const small = h.execute(addActivity(a, 'small', pd(1))).id!;
  h.execute(addActivity(a, 'big', pd(99)));
  h.execute(setProgress(small, { actual: pd(1), remaining: pd(0) }));
  const p = progressOf(tree);
  assert.equal(p.get(a)!.percent, 1); // 1 of 100, not 50%
  assert.equal(p.get(a)!.status, 'inProgress');
  assert.ok(p.get(first)!.empty);
});

test('PRG-02 an activity that needs an estimate marks every ancestor', () => {
  const { tree, h, wp } = project();
  const a = wp('A');
  const x = h.execute(addActivity(a, 'x', pd(5))).id!;
  h.execute(setProgress(x, { actual: pd(6) }));
  const p = progressOf(tree);
  for (const id of [x, a, tree.rootId]) {
    assert.equal(p.get(id)!.needsEstimate, true, id);
  }
  assert.equal(p.get(tree.rootId)!.status, 'inProgress');
  assert.equal(p.get(a)!.percent, 99);
});

test('PRG-model an element is done only when every activity is done and no planning package remains', () => {
  const { tree, h, wp, first } = project();
  const a = wp('A');
  const x = h.execute(addActivity(a, 'x', pd(2))).id!;
  const y = h.execute(addActivity(a, 'y', pd(3))).id!;
  h.execute(markDone(x));
  assert.equal(progressOf(tree).get(a)!.status, 'inProgress');
  h.execute(markDone(y));
  assert.equal(progressOf(tree).get(a)!.status, 'done');
  assert.equal(progressOf(tree).get(a)!.percent, 100);
  // the project still has a planning package (the new project's first element), so it is not done
  assert.equal(progressOf(tree).get(tree.rootId)!.status, 'inProgress');
  assert.equal(progressOf(tree).get(first)!.status, 'notStarted');
  h.execute(setRough(first, pd(2)));
  assert.equal(progressOf(tree).get(tree.rootId)!.status, 'inProgress'); // a rough estimate is still work to plan
});

test('PRG-model a planning package with a rough estimate counts as plan and remaining, with the rough flag', () => {
  const { tree, h, first } = project();
  h.execute(setRough(first, pd(4)));
  const p = progressOf(tree);
  assert.deepEqual([days(p.get(first)!.planned), days(p.get(first)!.remaining), p.get(first)!.actual], [4, 4, 0]);
  assert.equal(p.get(first)!.rough, true);
  assert.equal(p.get(first)!.empty, false);
  assert.equal(p.get(tree.rootId)!.rough, true);
  assert.equal(days(p.get(tree.rootId)!.forecast), 4);
});

test('PRG-model a project with no activities shows empty everywhere and is not done', () => {
  const { tree } = project();
  const root = progressOf(tree).get(tree.rootId)!;
  assert.deepEqual([root.empty, root.percent, root.status], [true, 0, 'notStarted']);
});

// ---- random trees: INV-13 to INV-16 ----
function randomTree(seed: number): Tree {
  const rnd = mulberry32(seed);
  const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
  const tree = createTree('R', { hoursPerDay: pick([6, 7.5, 8]) });
  const h = new History(tree);
  const els = [tree.rootId];
  for (let i = 0; i < 12; i++) {
    const parent = pick(els);
    try {
      if (rnd() < 0.4) {
        els.push(h.execute(addElement(parent, `e${i}`)).id!);
      }
      else {
        const planned = rnd() < 0.15 ? null : { value: Math.round(rnd() * 40) / 4, unit: pick(['pd', 'ph'] as const) };
        const id = h.execute(addActivity(parent, `a${i}`, planned)).id!;
        const r = rnd();
        const eff = (): Effort => ({ value: Math.round(rnd() * 40) / 4, unit: pick(['pd', 'ph'] as const) });
        if (r < 0.3) {
          h.execute(setProgress(id, { actual: eff() }));
        }
        else if (r < 0.5) {
          h.execute(setProgress(id, { actual: eff(), remaining: eff() }));
        }
        else if (r < 0.65) {
          h.execute(markDone(id));
        }
        else if (r < 0.75) {
          h.execute(setProgress(id, { remaining: eff() }));
        }
      }
    }
    catch { /* a refused add (mixing rule) is part of the game */ }
  }
  for (const id of els) {
    if (id !== tree.rootId && rnd() < 0.2) {
      try {
        h.execute(setRough(id, { value: Math.round(rnd() * 20) / 4, unit: 'pd' }));
      }
      catch { /* has children */ }
    }
  }
  return tree;
}

test('INV-13..16 on 200 random trees: forecast, sums, percent range, and when an element is done', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const tree = randomTree(seed);
    const p = progressOf(tree);
    for (const id of subtreeIds(tree, tree.rootId)) {
      const q = p.get(id)!;
      const where = `seed ${seed} ${id}`;
      assert.ok(Math.abs(q.forecast - (q.actual + q.remaining)) < 1e-9, `INV-13 ${where}`);
      assert.ok(q.percent >= 0 && q.percent <= 100, `INV-15 ${where}`);
      if (q.percent === 100) {
        assert.equal(q.status, 'done', `INV-15 ${where}`);
      }
      const n = node(tree, id);
      if (n.type === 'element') {
        const below = subtreeIds(tree, id).filter((i) => i !== id);
        const acts = below.filter((i) => node(tree, i).type === 'activity');
        const sum = (k: 'planned' | 'actual' | 'remaining') =>
          below.filter((i) => node(tree, i).type === 'activity' || (node(tree, i).children ?? []).length === 0)
            .reduce((s, i) => s + p.get(i)![k], 0) + (n.children.length === 0 ? q[k] : 0);
        for (const k of ['planned', 'actual', 'remaining'] as const) {
          assert.ok(Math.abs(q[k] - sum(k)) < 1e-9, `INV-14 ${k} ${where}`);
        }
        const planning = below.some((i) => {
          const m = node(tree, i);
          return m.type === 'element' && m.children.length === 0;
        }) || (n.children.length === 0 && id !== tree.rootId);
        const everyDone = acts.length > 0 && acts.every((i) => p.get(i)!.status === 'done');
        assert.equal(q.status === 'done', everyDone && !planning, `INV-16 ${where}`);
      }
    }
  }
});

test('PRG-17 switching the display unit pd -> ph -> pd changes no stored value and no percent', () => {
  const h = new History(createTree('P', { hoursPerDay: 7.5 }));
  const wp = h.execute(addElement(h.tree.rootId, 'WP')).id!;
  const a = h.execute(addActivity(wp, 'A')).id!;
  h.execute(setProgress(a, { actual: pd(0.33), remaining: pd(1.1) }));
  (node(h.tree, a) as ActivityNode).effort = pd(2);
  const snap = () => JSON.stringify([h.tree.nodes, [...progressOf(h.tree)].map(([k, v]) => [k, v.percent, v.status])]);
  const before = snap();
  const raw = JSON.stringify(h.tree.nodes);
  h.execute(setSettings({ displayUnit: 'ph' }));
  assert.equal(JSON.stringify(h.tree.nodes), raw);
  h.execute(setSettings({ displayUnit: 'pd' }));
  assert.equal(snap(), before);
});

test('PRG-21 a package adds up what its activities go over and what they save, so the two never cancel out', () => {
  const { tree, h, a, a1, a2, root } = sample(); // Design 3 pd (24 h), Build 12 ph
  h.execute(setProgress(a1, { actual: { value: 2, unit: 'pd' }, remaining: { value: 0, unit: 'pd' } })); // saves 8 h
  h.execute(setProgress(a2, { actual: { value: 20, unit: 'ph' }, remaining: { value: 0, unit: 'ph' } })); // over 8 h
  const all = progressOf(tree);
  assert.deepEqual([all.get(a1)!.over, all.get(a1)!.under], [0, 8]);
  assert.deepEqual([all.get(a2)!.over, all.get(a2)!.under], [8, 0]);
  const pack = all.get(a)!;
  assert.equal(pack.forecast, pack.planned); // on plan as a whole ...
  assert.deepEqual([pack.over, pack.under], [8, 8]); // ... yet with 8 h beyond and 8 h saved
  assert.deepEqual([all.get(root)!.over, all.get(root)!.under], [8, 8]);
});

test('PRG-21 no plan, work in progress and a rough estimate carry no overrun and no saving', () => {
  const { tree, h, a1, a2, b1 } = sample();
  h.execute(setProgress(a1, { actual: { value: 1, unit: 'pd' } })); // remaining derived: the forecast is the plan
  h.execute(setProgress(a2, { actual: { value: 4, unit: 'ph' }, remaining: { value: 8, unit: 'ph' } }));
  const all = progressOf(tree);
  for (const id of [a1, a2, b1]) {
    assert.deepEqual([all.get(id)!.over, all.get(id)!.under], [0, 0]);
  }
});
