import test from 'node:test';
import assert from 'node:assert/strict';
import { History, addElement, move } from '../src/model/commands.js';
import { layout, type LayoutResult } from '../src/layout/layout.js';
import { setCollapsed } from '../src/model/tree.js';
import { dropTarget } from '../src/view/drop.js';
import { navigate } from '../src/view/nav.js';
import { asEl, sample } from './helpers.js';

// world point inside a node at fractions (fx, fy) of its box
const at = (res: LayoutResult, id: string, fx: number, fy: number): [number, number] => {
  const p = res.nodes.get(id)!;
  return [p.x + p.w * fx, p.y + p.h * fy];
};

test('drop: anywhere over a package means into it, as its last child', () => {
  const { tree, root, a, b, b1 } = sample();
  const res = layout(tree);
  // over B (a summary package): every part of the box, edges included, makes it the last child
  for (const fx of [0.02, 0.1, 0.5, 0.9, 0.98]) {
    const t = dropTarget(tree, res, a, ...at(res, b, fx, 0.5))!;
    assert.deepEqual([t.mode, t.parentId, t.index, t.ok], ['into', b, 1, true], `fx ${fx}`); // after B1
    assert.equal(t.indicator.type, 'box');
  }
  // the project root takes packages the same way
  let t = dropTarget(tree, res, b1, ...at(res, root, 0.5, 0.5))!;
  assert.deepEqual([t.mode, t.parentId, t.index, t.ok], ['into', root, 2, true]);
  // a work package cannot take a package: refused, not silently redirected
  t = dropTarget(tree, res, b1, ...at(res, a, 0.5, 0.5))!;
  assert.equal(t.ok, false);
  assert.match(t.reason!, /holds activities/);
});

test('drop: same place is a no-op, and a package ends up last among its new siblings', () => {
  const { tree, h, root, a, b } = sample();
  const c = h.execute(addElement(root, 'C')).id!;
  const res = layout(tree);
  let t = dropTarget(tree, res, a, ...at(res, b, 0.5, 0.5))!; // A into B (B1 is its only child)
  assert.deepEqual([t.mode, t.parentId, t.index, t.ok, t.noop], ['into', b, 1, true, false]);
  h.execute(move(a, t.parentId, t.index));
  assert.deepEqual(asEl(tree, b).children.slice(-1), [a]);
  const res2 = layout(tree);
  t = dropTarget(tree, res2, a, ...at(res2, b, 0.5, 0.5))!; // already B's last child
  assert.equal(t.noop, true);
  assert.ok(c);
});

test('drop: invalid drops are refused with a reason', () => {
  const { tree, root, a, b, b1, a1, a2 } = sample();
  const res = layout(tree);
  assert.equal(dropTarget(tree, res, b, ...at(res, b1, 0.5, 0.5))!.ok, false); // own subtree
  assert.match(dropTarget(tree, res, b, ...at(res, b1, 0.5, 0.5))!.reason!, /own subtree/);
  assert.match(dropTarget(tree, res, b1, ...at(res, a1, 0.5, 0.5))!.reason!, /activity/);   // element onto activity
  assert.match(dropTarget(tree, res, a1, ...at(res, b, 0.5, 0.5))!.reason!, /work packages or planning/); // activity onto summary
  assert.match(dropTarget(tree, res, root, ...at(res, a, 0.5, 0.5))!.reason!, /root/);
  assert.equal(dropTarget(tree, res, a1, 5000, 5000), null);
  assert.equal(dropTarget(tree, res, a1, ...at(res, a1, 0.5, 0.5)), null); // over itself
  assert.ok(a2);
});

test('drop: activities reorder within a work package and move onto planning packages', () => {
  const { tree, a, b1, a1, a2 } = sample();
  const res = layout(tree);
  let t = dropTarget(tree, res, a1, ...at(res, a2, 0.5, 0.8))!;
  assert.deepEqual([t.mode, t.parentId, t.index, t.ok], ['after', a, 1, true]);
  assert.equal(t.indicator.type, 'hbar');
  t = dropTarget(tree, res, a2, ...at(res, a1, 0.5, 0.2))!;
  assert.deepEqual([t.mode, t.index, t.ok], ['before', 0, true]);
  t = dropTarget(tree, res, a1, ...at(res, b1, 0.5, 0.5))!;
  assert.deepEqual([t.mode, t.parentId, t.ok], ['into', b1, true]);
});

test('nav: up/down/left/right over visible nodes, collapsed nodes expand first', () => {
  const { tree, root, a, b, b1, a1, a2 } = sample();
  const res = layout(tree);
  assert.deepEqual(navigate(tree, res, root, 'ArrowDown'), { select: a });
  assert.deepEqual(navigate(tree, res, a, 'ArrowRight'), { select: b });
  assert.deepEqual(navigate(tree, res, b, 'ArrowLeft'), { select: a });
  assert.equal(navigate(tree, res, a, 'ArrowLeft'), null);
  assert.deepEqual(navigate(tree, res, a, 'ArrowDown'), { select: a1 });
  assert.deepEqual(navigate(tree, res, a1, 'ArrowDown'), { select: a2 });
  assert.equal(navigate(tree, res, a2, 'ArrowDown'), null);
  assert.deepEqual(navigate(tree, res, a2, 'ArrowUp'), { select: a1 });
  assert.deepEqual(navigate(tree, res, a1, 'ArrowUp'), { select: a });
  assert.deepEqual(navigate(tree, res, b1, 'ArrowUp'), { select: b });
  assert.deepEqual(navigate(tree, res, b1, 'Home'), { select: root });
  assert.equal(navigate(tree, res, root, 'ArrowUp'), null);
  setCollapsed(tree, b, true);
  assert.deepEqual(navigate(tree, layout(tree), b, 'ArrowDown'), { expand: b });
});

test('drop: the gap beside a package and the space left of the first one count as before/after', () => {
  const { tree, root, a, b } = sample(); // root > A (first), B
  const res = layout(tree);
  const pa = res.nodes.get(a)!;
  const pb = res.nodes.get(b)!;
  const y = pa.y + pa.h / 2;
  // left of the first sibling, outside every box
  let t = dropTarget(tree, res, b, pa.x - 30, y)!;
  assert.deepEqual([t.mode, t.targetId, t.parentId, t.index, t.ok], ['before', a, root, 0, true]);
  // in the gap between A and B: nearest side wins
  t = dropTarget(tree, res, b, pa.x + pa.w + 4, y)!;
  assert.equal(t.targetId, a);
  assert.equal(t.mode, 'after');
  // too far away from anything: no target
  assert.equal(dropTarget(tree, res, b, pa.x - 300, y), null);
  // between rows: no target
  assert.equal(dropTarget(tree, res, b, pa.x - 30, pb.y - 2), null);
});
