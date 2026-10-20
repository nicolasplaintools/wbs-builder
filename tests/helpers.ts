import { History, addActivity, addElement } from '../src/model/commands.js';
import { createTree, element, node, type ActivityNode, type ElementNode, type Tree,
  type WbsNode } from '../src/model/tree.js';

// Project > A (work package: 2 activities) , B (summary) > B1 (planning package)
export function sample() {
  const tree = createTree('Project');
  const h = new History(tree);
  const root = tree.rootId;
  const first = asEl(tree, root).children[0]; // "New element"
  const a = first;
  const b = h.execute(addElement(root, 'B')).id!;
  const b1 = h.execute(addElement(b, 'B1')).id!;
  const a1 = h.execute(addActivity(a, 'Design', { value: 3, unit: 'pd' })).id!;
  const a2 = h.execute(addActivity(a, 'Build', { value: 12, unit: 'ph' })).id!;
  return { tree, h, root, a, b, b1, a1, a2 };
}

// ---- typed accessors for tests: fail loudly instead of returning undefined ----
export function must<T>(v: T | null | undefined, what = 'value'): T {
  if (v === null || v === undefined) throw new Error(`expected a ${what}`);
  return v;
}
export const asEl = (tree: Tree, id: string): ElementNode => element(tree, id);
export const asAct = (tree: Tree, id: string): ActivityNode => {
  const n = node(tree, id);
  if (n.type !== 'activity') throw new Error(`${id} is not an activity`);
  return n;
};
export const byName = (tree: Tree,
  name: string): WbsNode => must(Object.values(tree.nodes).find((n) => n.name === name), `node named ${name}`);
