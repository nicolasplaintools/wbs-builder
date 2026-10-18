import test from 'node:test';
import assert from 'node:assert/strict';
import { History, addElement, move } from '../src/model/commands.js';
import { layout } from '../src/layout/layout.js';
import { setCollapsed } from '../src/model/tree.js';
import { dropTarget } from '../src/view/drop.js';
import { navigate } from '../src/view/nav.js';
import { sample } from './helpers.js';

// world point inside a node at fractions (fx, fy) of its box
const at = (res, id, fx, fy) => {
  const p = res.nodes.get(id);
  return [p.x + p.w * fx, p.y + p.h * fy];
};

test('drop: middle of an element = into (last child), edges = before/after a sibling', () => {
  const { tree, root, a, b, b1 } = sample();
  const res = layout(tree);
  let t = dropTarget(tree, res, b1, ...at(res, a, 0.5, 0.5));
  // a is a work package and cannot take packages: the middle then means "next to it", by pointer side
  assert.deepEqual([t.mode, t.parentId, t.ok], ['after', root, true]);
  t = dropTarget(tree, res, b1, ...at(res, a, 0.4, 0.5));
  assert.deepEqual([t.mode, t.parentId, t.index, t.ok], ['before', root, 0, true]);

  t = dropTarget(tree, res, b1, ...at(res, root, 0.5, 0.5));
  assert.equal(t.mode, 'into');
  assert.equal(t.parentId, root);
  assert.equal(t.index, 2); // after A and B
  assert.equal(t.ok, true);

  t = dropTarget(tree, res, b1, ...at(res, a, 0.1, 0.5));
  assert.deepEqual([t.mode, t.parentId, t.index, t.ok], ['before', root, 0, true]);
  t = dropTarget(tree, res, b1, ...at(res, a, 0.9, 0.5));
  assert.deepEqual([t.mode, t.parentId, t.index, t.ok], ['after', root, 1, true]);
  assert.equal(t.indicator.type, 'vbar');
});

test('drop: index accounts for the dragged node leaving its old slot; same place is a no-op', () => {
  const { tree, h, root, a, b } = sample();
  const c = h.execute(addElement(root, 'C')).id;
  const res = layout(tree);
  // drag A after C: A leaves slot 0, so the children are [B, C] and A goes to index 2
  let t = dropTarget(tree, res, a, ...at(res, c, 0.9, 0.5));
  assert.deepEqual([t.mode, t.index, t.ok, t.noop], ['after', 2, true, false]);
  h.execute(move(a, root, t.index));
  assert.deepEqual(tree.nodes[root].children, [b, c, a]);
  const res2 = layout(tree);
  t = dropTarget(tree, res2, a, ...at(res2, c, 0.9, 0.5)); // already right after C
  assert.equal(t.noop, true);
});

test('drop: invalid drops are refused with a reason', () => {
  const { tree, root, a, b, b1, a1, a2 } = sample();
  const res = layout(tree);
  assert.equal(dropTarget(tree, res, b, ...at(res, b1, 0.5, 0.5)).ok, false); // own subtree
  assert.match(dropTarget(tree, res, b, ...at(res, b1, 0.5, 0.5)).reason, /own subtree/);
  assert.match(dropTarget(tree, res, b1, ...at(res, a1, 0.5, 0.5)).reason, /activity/);   // element onto activity
  assert.match(dropTarget(tree, res, a1, ...at(res, b, 0.5, 0.5)).reason, /work packages or planning/); // activity onto summary
  assert.match(dropTarget(tree, res, root, ...at(res, a, 0.5, 0.5)).reason, /root/);
  assert.equal(dropTarget(tree, res, a1, 5000, 5000), null);
  assert.equal(dropTarget(tree, res, a1, ...at(res, a1, 0.5, 0.5)), null); // over itself
  assert.ok(a2);
});

test('drop: activities reorder within a work package and move onto planning packages', () => {
  const { tree, a, b1, a1, a2 } = sample();
  const res = layout(tree);
  let t = dropTarget(tree, res, a1, ...at(res, a2, 0.5, 0.8));
  assert.deepEqual([t.mode, t.parentId, t.index, t.ok], ['after', a, 1, true]);
  assert.equal(t.indicator.type, 'hbar');
  t = dropTarget(tree, res, a2, ...at(res, a1, 0.5, 0.2));
  assert.deepEqual([t.mode, t.index, t.ok], ['before', 0, true]);
  t = dropTarget(tree, res, a1, ...at(res, b1, 0.5, 0.5));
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
  const pa = res.nodes.get(a);
  const pb = res.nodes.get(b);
  const y = pa.y + pa.h / 2;
  // left of the first sibling, outside every box
  let t = dropTarget(tree, res, b, pa.x - 30, y);
  assert.deepEqual([t.mode, t.targetId, t.parentId, t.index, t.ok], ['before', a, root, 0, true]);
  // in the gap between A and B: nearest side wins
  t = dropTarget(tree, res, b, pa.x + pa.w + 4, y);
  assert.equal(t.targetId, a);
  assert.equal(t.mode, 'after');
  // too far away from anything: no target
  assert.equal(dropTarget(tree, res, b, pa.x - 300, y), null);
  // between rows: no target
  assert.equal(dropTarget(tree, res, b, pa.x - 30, pb.y - 2), null);
});
