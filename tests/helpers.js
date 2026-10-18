import { History, addActivity, addElement } from '../src/model/commands.js';
import { createTree } from '../src/model/tree.js';

// Project > A (work package: 2 activities) , B (summary) > B1 (planning package)
export function sample() {
  const tree = createTree('Project');
  const h = new History(tree);
  const root = tree.rootId;
  const first = tree.nodes[root].children[0]; // "New element"
  const a = first;
  const b = h.execute(addElement(root, 'B')).id;
  const b1 = h.execute(addElement(b, 'B1')).id;
  const a1 = h.execute(addActivity(a, 'Design', { value: 3, unit: 'pd' })).id;
  const a2 = h.execute(addActivity(a, 'Build', { value: 12, unit: 'ph' })).id;
  return { tree, h, root, a, b, b1, a1, a2 };
}
