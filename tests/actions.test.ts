import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NEW_ELEMENT_NAME, addChildActivity, addChildElement, deleteNode, editNode, pasteAsChild, reorder, subtreeSummary,
} from '../src/model/edit-commands/actions.js';
import { ModelError, kind, setCollapsed } from '../src/model/tree.js';
import { asAct, asEl, sample } from './helpers.js';

test('add child opens a collapsed parent and gives the node its placeholder name', () => {
  const { tree, h, b, b1 } = sample();
  setCollapsed(tree, b, true);
  const id = addChildElement(h, b);
  assert.equal(asEl(tree, b).collapsed, false);
  assert.equal(tree.nodes[id]!.name, NEW_ELEMENT_NAME);
  const act = addChildActivity(h, b1);
  assert.equal(kind(tree, b1), 'workPackage');
  h.undo();
  assert.equal(tree.nodes[act], undefined);
});

test('editNode applies name and effort as one undo step and ignores empty names', () => {
  const { tree, h, a1 } = sample();
  const steps = h.undoStack.length;
  assert.equal(editNode(h, a1, { name: ' Design API ', effort: { value: 5, unit: 'ph' } }), true);
  assert.equal(h.undoStack.length, steps + 1);
  assert.equal(tree.nodes[a1]!.name, 'Design API');
  assert.deepEqual(asAct(tree, a1).effort, { value: 5, unit: 'ph' });
  h.undo();
  assert.equal(tree.nodes[a1]!.name, 'Design');
  assert.deepEqual(asAct(tree, a1).effort, { value: 3, unit: 'pd' });
  assert.equal(editNode(h, a1, { name: '   ' }), false); // reverts: nothing changes
  assert.equal(editNode(h, a1, { name: 'Design', effort: { value: 3, unit: 'pd' } }), false);
  assert.equal(h.undoStack.length, steps);
  editNode(h, a1, { effort: null });
  assert.equal(asAct(tree, a1).effort, null);
});

test('effort can be edited on activities only', () => {
  const { tree, h, a, b1 } = sample();
  const act = addChildActivity(h, b1);
  assert.equal(editNode(h, act, { effort: { value: 2, unit: 'pd' } }), true);
  assert.deepEqual(asAct(tree, act).effort, { value: 2, unit: 'pd' });
  assert.equal(editNode(h, a, { effort: { value: 2, unit: 'pd' } }), false);
});

test('delete summary counts the subtree and its effort; '
  + 'delete selects the next sibling, else the previous, else the parent', () => {
  const { tree, h, root, a, b } = sample();
  assert.deepEqual(subtreeSummary(tree, a), { nodes: 3, hours: 36, recorded: 0 });
  assert.deepEqual(subtreeSummary(tree, b), { nodes: 2, hours: 0, recorded: 0 });
  assert.equal(subtreeSummary(tree, root).nodes, 6);
  assert.equal(deleteNode(h, a), b); // next sibling
  assert.equal(tree.nodes[a], undefined);
  h.undo();
  assert.ok(tree.nodes[a]);
  assert.equal(deleteNode(h, b), a); // no next sibling: the previous one
  assert.equal(deleteNode(h, a), root); // an only child: the parent
});

test('reorder moves among siblings and stops at the ends', () => {
  const { tree, h, root, a, b } = sample();
  assert.equal(reorder(h, a, -1), false);
  assert.equal(reorder(h, root, 1), false);
  assert.equal(reorder(h, a, 1), true);
  assert.deepEqual(asEl(tree, root).children, [b, a]);
  assert.equal(reorder(h, a, 1), false);
  h.undo();
  assert.deepEqual(asEl(tree, root).children, [a, b]);
});

test('paste as child appends; refused pastes throw and change nothing', () => {
  const { tree, h, a, b, b1, a1 } = sample();
  pasteAsChild(h, a1, b1);
  assert.equal(kind(tree, b1), 'workPackage');
  assert.throws(() => pasteAsChild(h, b, b1), ModelError);
  assert.throws(() => pasteAsChild(h, b1, b1), ModelError);
  assert.equal(asEl(tree, b).children.includes(b1), true);
  assert.ok(a);
});
