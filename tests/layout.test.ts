import test from 'node:test';
import assert from 'node:assert/strict';
import { History, addActivity, addElement } from '../src/model/edit-commands/commands.js';
import { collapseOneLevel, expandOneLevel, maxDepth, visibleDepth } from '../src/model/levels.js';
import { createTree, setCollapsed } from '../src/model/tree.js';
import { estimateLines, layout, type LayoutResult, type Placed } from '../src/layout/layout.js';
import { asEl, nodesOf, sample } from './helpers.js';
import { demoTree } from '../src/files/samples/demo.js';

const overlaps = (a: Placed, b: Placed): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h
  && b.y < a.y + a.h;
const noOverlaps = (res: LayoutResult): void => {
  const ps = [...res.nodes.values()];
  for (let i = 0; i < ps.length; i++) {
    for (let j = i + 1; j < ps.length; j++) {
      assert.ok(!overlaps(ps[i], ps[j]),
    `${ps[i].id} overlaps ${ps[j].id}`);
    }
  }
};

// chain of `levels` elements; each level-1..levels-1 node has 2 children
function deepTree(levels: number) {
  const tree = createTree('P');
  const h = new History(tree);
  const grow = (id: string, l: number): void => {
    if (l >= levels) {
      return;
    }
    for (let i = 0; i < 2; i++) {
      grow(h.execute(addElement(id, `E${l}${i}`)).id!, l + 1);
    }
  };
  grow(tree.rootId, 1);
  return { tree, h };
}

test('layout: parents are centred over children, levels are rows, nothing overlaps', () => {
  const { tree, root, a, b, b1 } = sample();
  const res = layout(tree);
  noOverlaps(res);
  const cx = (id: string): number => res.nodes.get(id)!.x + res.nodes.get(id)!.w / 2;
  assert.equal(cx(root), (cx(a) + cx(b)) / 2);
  assert.equal(res.nodes.get(a)!.y, res.nodes.get(b)!.y);
  assert.ok(res.nodes.get(b1)!.y > res.nodes.get(b)!.y);
  assert.equal(res.nodes.get(root)!.level, 1);
  assert.equal(res.nodes.get(b1)!.level, 3);
  assert.ok([...res.nodes.values()].every((p) => p.x >= 0 && p.y >= 0));
  assert.equal(res.edges.length, 3);
});

test('layout: activities stack under their work package and can be hidden', () => {
  const { tree, a, a1, a2 } = sample();
  const res = layout(tree);
  const wp = res.nodes.get(a)!;
  const p1 = res.nodes.get(a1)!;
  const p2 = res.nodes.get(a2)!;
  assert.ok(p1.y >= wp.y + wp.h);
  assert.ok(p2.y >= p1.y + p1.h);
  assert.equal(p1.x, wp.x); // flush with the work package's left edge
  assert.equal(p2.x, wp.x);
  assert.equal(layout(tree, { showActivities: false }).nodes.has(a1), false);
});

test('layout: collapsed nodes hide their subtree and report a hidden count', () => {
  const { tree, a, b, b1, a1 } = sample();
  setCollapsed(tree, b, true);
  setCollapsed(tree, a, true);
  const res = layout(tree);
  assert.equal(res.nodes.has(b1), false);
  assert.equal(res.nodes.has(a1), false);
  assert.equal(res.nodes.get(b)!.hidden, 1);
  assert.equal(res.nodes.get(a)!.hidden, 2);
  assert.equal(layout(tree, { showActivities: false }).nodes.get(a)!.hidden, 0);
});

test('layout: a branch can be laid out on its own', () => {
  const { tree, b, b1 } = sample();
  const res = layout(tree, { rootId: b });
  assert.deepEqual([...res.nodes.keys()].sort(), [b, b1].sort());
  assert.equal(res.nodes.get(b)!.y, 0);
  assert.equal(res.nodes.get(b)!.x, 0);
});

test('layout: names wrap to at most 3 lines and grow the node', () => {
  assert.equal(estimateLines('Back end', 28, 3), 1);
  assert.equal(estimateLines('word '.repeat(40), 28, 3), 3);
  assert.equal(estimateLines('x'.repeat(200), 28, 3), 3);
  assert.equal(estimateLines('', 28, 3), 1);
  const { tree, a } = sample();
  tree.nodes[a]!.name = 'A very long deliverable name that must wrap onto several lines';
  const long = layout(tree).nodes.get(a)!;
  const short = layout(sample().tree).nodes.get(sample().a)!;
  assert.ok(long.h > short.h);
});

test('layout: 500 nodes in under 50 ms, no overlaps', () => {
  const tree = createTree('P');
  const h = new History(tree);
  const parents = [tree.rootId];
  for (let i = 0; i < 80; i++) {
    parents.push(h.execute(addElement(parents[Math.floor(i / 4)], `E${i}`)).id!);
  }
  for (const p of parents.slice(21)) {
    for (let j = 0; j < 8; j++) {
      h.execute(addActivity(p, `act ${j}`,
        { value: 1, unit: 'pd' }));
    }
  }
  assert.ok(Object.keys(tree.nodes).length >= 500);
  layout(tree); // warm up
  const t0 = performance.now();
  const res = layout(tree);
  const ms = performance.now() - t0;
  noOverlaps(res);
  assert.ok(ms < 50, `layout took ${ms.toFixed(1)} ms`);
});

test('levels: 5-level tree, 3 collapses leave root + children, expand returns the full tree', () => {
  const { tree } = deepTree(5);
  assert.equal(maxDepth(tree), 5);
  assert.equal(visibleDepth(tree), 5);
  assert.equal(collapseOneLevel(tree), true);
  assert.equal(visibleDepth(tree), 4);
  collapseOneLevel(tree);
  collapseOneLevel(tree);
  assert.equal(visibleDepth(tree), 2);
  assert.equal(collapseOneLevel(tree), false); // stops at root + direct children
  assert.equal(visibleDepth(tree), 2);
  for (let i = 0; i < 3; i++) {
    assert.equal(expandOneLevel(tree), true);
  }
  assert.equal(visibleDepth(tree), 5);
  assert.equal(expandOneLevel(tree), false);
  assert.ok(nodesOf(tree).every((n) => n.type === 'activity' || !n.collapsed));
});

test('levels: expand makes progress when only a shallow node was collapsed by hand', () => {
  const { tree } = deepTree(4);
  const first = asEl(tree, tree.rootId).children[1]; // [0] is the empty "New element" leaf
  setCollapsed(tree, first, true);
  assert.equal(expandOneLevel(tree), true);
  assert.equal(asEl(tree, first).collapsed, false);
  assert.equal(expandOneLevel(tree), false);
});

test('layout: no two nodes overlap, activities included, even when work packages sit at different levels', () => {
  for (const n of [20, 60, 150, 300]) {
    const res = layout(demoTree(n));
    const all = [...res.nodes.values()];
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const p = all[i];
        const q = all[j];
        const hit = p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
        assert.ok(!hit, `demo ${n}: ${p.id} overlaps ${q.id}`);
      }
    }
  }
});

test('layout: the collapse button below a work package leaves room before its first activity', async () => {
  const { CHEVRON_HEIGHT } = await import('../src/layout/layout.js');
  const { tree, a, a1 } = sample();
  const res = layout(tree);
  const wp = res.nodes.get(a)!;
  assert.ok(res.nodes.get(a1)!.y >= wp.y + wp.h + 1 + CHEVRON_HEIGHT + 2, 'button overlaps the first activity');
});
