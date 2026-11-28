// Shared by the spec-*.test.ts files: test-spec cases keyed by ID, see the "Test spec: WBS builder" doc.
import { History, addActivity, addElement } from '../src/model/edit-commands/commands.js';
import { createTree, type Effort, type Tree } from '../src/model/tree.js';
import { rollup, toUnit } from '../src/model/calc/rollup.js';
import { asEl } from './helpers.js';

// hand-damaged file contents in the file-format cases are deliberately loosely typed
// eslint-disable-next-line @typescript-eslint/no-explicit-any, sonarjs/redundant-type-aliases
export type Raw = any;

export const pd = (value: number): Effort => ({ value, unit: 'pd' });
export const ph = (value: number): Effort => ({ value, unit: 'ph' });
export const fresh = (name = 'Alpha') => {
  const tree = createTree(name);
  const h = new History(tree);
  return { tree, h, first: asEl(tree, tree.rootId).children[0] };
};
export const total = (tree: Tree, id: string): number =>
  toUnit(rollup(tree).get(id)!.hours, tree.settings.displayUnit, tree.settings.hoursPerDay);

export const sampleTree = () => {
  const { tree, h, first } = fresh('Project Alpha');
  h.execute(addActivity(first, 'Design API', pd(3)));
  const e = h.execute(addElement(tree.rootId, 'B')).id!;
  h.execute(addElement(e, 'B1'));
  asEl(tree, e).collapsed = true;
  return tree;
};
