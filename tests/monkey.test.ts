// Monkey tests: random action sequences on a tree, with the invariants checked after every step.
// Seeded, so a failure names its seed and replays exactly: `MONKEY_SEED=17 tsx --test tests/monkey.test.ts`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { History, move, setRough, setSettings } from '../src/model/edit-commands/commands.js';
import { clearProgress, markDone, reopen, setProgress } from '../src/model/edit-commands/progress-commands.js';
import { progressOf } from '../src/model/calc/progress.js';
import {
  addChildActivity, addChildElement, deleteNode, editNode, pasteAsChild, reorder,
} from '../src/model/edit-commands/actions.js';
import { codes } from '../src/model/numbering.js';
import { hoursOf, rollup } from '../src/model/calc/rollup.js';
import {
  ModelError, createTree, node, parentOf, setCollapsed, setView, subtreeIds, type Effort, type Tree, type Unit,
} from '../src/model/tree.js';
import { parseFile, serialize, toJson, type WbsFile } from '../src/files/formats/file.js';
import { parseOutline, toOutline } from '../src/files/formats/outline.js';
import { layout } from '../src/layout/layout.js';
import { dropTarget, type DropTarget } from '../src/chart/input/drop.js';
import { collapseOneLevel, expandOneLevel } from '../src/model/levels.js';
import { navigate } from '../src/chart/input/nav.js';
import { mulberry32, must, nodesOf } from './helpers.js';

const NAMES = ['Plan', 'Build', 'Test', 'Ship', 'Docs',
  'A very long package name that has to wrap over several lines in a box', 'Ünïcödé ✓', 'x'];
const HOSTILE = ['R&D <b> "q"', '  padded  ', 'tab\there', '日本語', '- dash', 'a | b', ''];

// collapsing and switching the view are not undo steps
const stripView = (s: WbsFile) => ({
  ...s,
  project: { ...s.project, view: undefined },
  nodes: s.nodes.map((n) => {
    const rest: Record<string, unknown> = { ...n };
    delete rest['collapsed'];
    return rest;
  }),
});

function checkTree(tree: Tree, where: string): void {
  const fail = (m: string): never => assert.fail(`${where}: ${m}`);
  const root = node(tree, tree.rootId);
  if (root.type !== 'element') {
    fail('root is not an element');
  }
  if (parentOf(tree, tree.rootId) !== null) {
    fail('root has a parent');
  }
  const seen = new Set<string>();
  let activityHours = 0;
  let roughHours = 0;
  const walk = (id: string): void => {
    if (seen.has(id)) {
      fail(`node ${id} reached twice`);
    }
    seen.add(id);
    const n = node(tree, id);
    if (n.type === 'activity') {
      if ('children' in n) {
        fail('an activity has children');
      }
      activityHours += hoursOf(n.effort, tree.settings.hoursPerDay);
      return;
    }
    // a rough estimate lives on a planning package only: childless, not the project
    const rough = n.roughEffort ?? null;
    if (rough) {
      if (n.children.length
        || id === tree.rootId) {
        fail(`"${n.name}" holds a rough estimate but is not a planning package`);
      }
      if (rough.value < 0 || !['pd', 'ph'].includes(rough.unit)) {
        fail(`"${n.name}" has an invalid rough estimate`);
      }
      roughHours += hoursOf(rough, tree.settings.hoursPerDay);
    }
    const types = new Set(n.children.map((c) => node(tree, c).type));
    if (types.size > 1) {
      fail(`"${n.name}" mixes packages and activities`);
    }
    if (id === tree.rootId && types.has('activity')) {
      fail('the root holds activities');
    }
    for (const c of n.children) {
      if (parentOf(tree, c) !== id) {
        fail(`parent map is wrong for ${c}`);
      }
      walk(c);
    }
  };
  walk(tree.rootId);
  const stored = Object.keys(tree.nodes).length;
  if (seen.size !== stored) {
    fail(`${stored - seen.size} node(s) are stored but unreachable`);
  }
  if (seen.size !== subtreeIds(tree, tree.rootId).length) {
    fail('subtreeIds disagrees with a walk');
  }

  const roll = rollup(tree);
  const total = roll.get(tree.rootId)!.hours;
  if (Math.abs(total - (activityHours + roughHours)) > 1e-9) {
    fail(`roll-up ${total} != activities ${activityHours} + rough ${roughHours}`);
  }
  // the rough flag is set exactly on the nodes that have a rough estimate in their subtree, and a rough package is not
  // "incomplete"
  for (const id of seen) {
    const n = node(tree, id);
    const below = subtreeIds(tree, id).some((i) => {
      const m = node(tree, i);
      return m.type === 'element' && !!m.roughEffort;
    });
    if (roll.get(id)!.rough !== below) {
      fail(`rough flag of "${n.name}" is ${roll.get(id)!.rough}, expected ${below}`);
    }
    if (n.type === 'element' && n.roughEffort
      && roll.get(id)!.incomplete) {
      fail(`"${n.name}" has a rough estimate yet is marked incomplete`);
    }
  }
  // progress: forecast = actual + remaining, percent in range and 100 only when done (INV-13, INV-15)
  for (const [id, q] of progressOf(tree)) {
    if (Math.abs(q.forecast - (q.actual + q.remaining)) > 1e-9) {
      fail(`forecast of ${id} is not actual + remaining`);
    }
    if (q.percent < 0 || q.percent > 100 || (q.percent === 100 && q.status !== 'done')) {
      fail(`percent of ${id}`);
    }
  }
  const c = codes(tree);
  if (c.size !== seen.size || new Set(c.values()).size !== seen.size) {
    fail('codes are missing or not unique');
  }

  const round = parseFile(toJson(tree));
  assert.deepEqual(serialize(round), serialize(tree), `${where}: save/open round trip`);
}

function checkLayout(tree: Tree, where: string): void {
  for (const showActivities of [true, false]) {
    const res = layout(tree, { showActivities });
    const all = [...res.nodes.values()];
    for (const p of all) {
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= -1e-6 && p.y >= -1e-6,
        `${where}: bad position for ${p.id}`);
      assert.ok(p.x + p.w <= res.width + 1e-6 && p.y + p.h <= res.height + 1e-6,
        `${where}: ${p.id} outside the chart bounds`);
    }
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const p = all[i];
        const q = all[j];
        assert.ok(!(p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h),
          `${where}: ${p.id} overlaps ${q.id} (activities ${showActivities})`);
      }
    }
  }
}

function run(seed: number, steps: number): Tree {
  const rnd = mulberry32(seed);
  const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
  const tree = createTree('Monkey', { hoursPerDay: pick([6, 7.5, 8]) });
  const history = new History(tree);
  const start = stripView(serialize(tree));
  const ids = () => Object.keys(tree.nodes);
  const effort = (): Effort | null => (rnd() < 0.2 ? null : { value: Math.round(rnd() * 80) / 4,
    unit: pick<Unit>(['pd', 'ph']) });
  const name = () => (rnd() < 0.15 ? pick(HOSTILE) : pick(NAMES));
  let cut = null;

  for (let step = 0; step < steps; step++) {
    const id = pick(ids());
    const other = pick(ids());
    const action = pick([
      'addEl', 'addEl', 'addAct', 'addAct', 'addAct', 'edit', 'edit', 'rough', 'rough', 'roughClear', 'delete',
      'reorder', 'move', 'move',
      'progress', 'progress', 'done', 'reopen', 'clearProgress', 'view',
      'cut', 'paste', 'collapse', 'expand', 'collapseNode', 'settings', 'undo', 'redo', 'drop', 'nav',
    ]);
    const before = JSON.stringify(serialize(tree));
    const label = `seed ${seed} step ${step} ${action}`;
    let refused = false;
    try {
      switch (action) {
        case 'addEl': addChildElement(history, id); break;
        case 'addAct': addChildActivity(history, id); break;
        case 'edit': editNode(history, id, { name: name(), effort: effort() }); break;
        // through the editor (silently ignores a node that takes none) and straight at the command (must refuse)
        case 'rough':
          if (rnd() < 0.5) {
            editNode(history, id, { rough: effort() });
          }
          else {
            history.execute(setRough(id, effort()));
          }
          break;
        case 'progress': history.execute(setProgress(id, rnd() < 0.5 ? { actual: effort() }
          : { actual: effort(), remaining: effort() })); break;
        case 'done': history.execute(markDone(id)); break;
        case 'reopen': history.execute(reopen(id)); break;
        case 'clearProgress': history.execute(clearProgress(id)); break;
        case 'view': setView(tree, pick(['plan', 'progress'])); break;
        case 'roughClear': history.execute(setRough(id, null)); break;
        case 'delete': deleteNode(history, id); break;
        case 'reorder': reorder(history, id, pick([-1, 1])); break;
        case 'move': pasteAsChild(history, id, other); break;
        case 'cut': cut = id; break;
        case 'paste': if (cut && tree.nodes[cut]) {
          pasteAsChild(history, cut, id);
        } break;
        case 'collapse': collapseOneLevel(tree); break;
        case 'expand': expandOneLevel(tree); break;
        case 'collapseNode': setCollapsed(tree, id, rnd() < 0.5); break;
        case 'settings': history.execute(setSettings({ hoursPerDay: pick([4, 6, 8, 10]),
          displayUnit: pick(['pd', 'ph']) })); break;
        case 'undo': history.undo(); break;
        case 'redo': history.redo(); break;
        case 'drop': {
          const res = layout(tree, { showActivities: rnd() < 0.8 });
          const wx = rnd() * (res.width + 300) - 150;
          const wy = rnd() * (res.height + 200) - 100;
          const t = dropTarget(tree, res, id, [wx, wy]); // must never throw, whatever is under the pointer
          if (t?.ok && !t.noop) {
            history.execute(moveFor(id, t));
          }
          break;
        }
        case 'nav': {
          const res = layout(tree, { showActivities: rnd() < 0.8 });
          if (!res.nodes.has(id)) {
            break;
          }
          const r = navigate(tree, res, id, pick(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home']));
          const target = r && ('select' in r ? r.select : r.expand);
          if (r) {
            assert.ok(target && tree.nodes[target], `${label}: navigation led nowhere`);
          }
          break;
        }
        default: break;
      }
    }
    catch (e) {
      if (!(e instanceof ModelError)) {
        throw new Error(`${label}: unexpected ${(e as Error).stack ?? String(e)}`, { cause: e });
      }
      refused = true;
    }
    // a progress step undoes exactly (null against a stated value included) and redoes to the same result
    if (!refused && ['progress', 'done', 'reopen', 'clearProgress'].includes(action)) {
      const after = JSON.stringify(serialize(tree));
      history.undo();
      assert.equal(JSON.stringify(serialize(tree)), before, `${label}: undo did not restore the tree`);
      history.redo();
      assert.equal(JSON.stringify(serialize(tree)), after, `${label}: redo did not repeat the step`);
    }
    // a refused action changes nothing
    if (refused) {
      assert.equal(JSON.stringify(serialize(tree)), before, `${label}: a refused action changed the tree`);
    }
    if (cut && !tree.nodes[cut]) {
      cut = null;
    }
    checkTree(tree, label);
    if (step % 6 === 0) {
      checkLayout(tree, label);
    }
  }

  // undo everything: back to the empty project; redo everything: back to the newest state
  let redone = true;
  while (redone) {
    redone = history.redo();
  }
  const end = JSON.stringify(stripView(serialize(tree)));
  while (history.canUndo) {
    history.undo();
  }
  checkTree(tree, `seed ${seed} after undoing everything`);
  assert.deepEqual(stripView(serialize(tree)), start, `seed ${seed}: undoing everything does not restore the start`);
  while (history.canRedo) {
    history.redo();
  }
  assert.equal(JSON.stringify(stripView(serialize(tree))), end,
    `seed ${seed}: redoing everything does not restore the end`);
  return tree;
}

const moveFor = (id: string, t: DropTarget) => move(id, t.parentId, t.index);

const seeds = process.env.MONKEY_SEED ? [Number(process.env.MONKEY_SEED)] : Array.from({ length: 40 }, (_, i) => i + 1);

test(`monkey: ${seeds.length} random sessions keep every invariant `
  + '(tree shape, roll-up, codes, save/open, undo/redo, layout)', () => {
  for (const seed of seeds) {
    run(seed, 150);
  }
});

test('monkey: the outline round trip survives random trees', () => {
  for (const seed of seeds) {
    const tree = run(seed, 60);
    // outline files cannot carry every character, so use trees whose names are safe in that format
    for (const n of nodesOf(tree)) {
      n.name = n.name.replace(/[|\t]/g, ' ').replace(/^[-\s]+/, '').trim()
      || 'n';
    }
    const out = toOutline(tree);
    const { tree: back, errors } = parseOutline(out, tree.settings);
    assert.deepEqual(errors, [], `seed ${seed}: ${out}`);
    assert.equal(toOutline(must(back)), out, `seed ${seed}: outline is not stable`);
  }
});
