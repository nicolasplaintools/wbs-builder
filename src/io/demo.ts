import { History, addActivity, addElement } from '../model/commands.js';
import { createTree, type Tree } from '../model/tree.js';

// ~n-node tree for performance checks: elements with 4 children each, activities on the leaves
export function demoTree(n = 500): Tree {
  const tree = createTree('Demo project');
  const h = new History(tree, { limit: 1 });
  const elements: string[] = [tree.rootId];
  let count = 2;
  for (let i = 0; count < n * 0.15; i++) {
    elements.push(h.execute(addElement(elements[Math.floor(i / 4)], `Deliverable ${i + 1}`)).id!);
    count++;
  }
  const leaves = elements.slice(Math.ceil(elements.length / 4));
  for (let i = 0; count < n; i++) {
    h.execute(addActivity(leaves[i % leaves.length], `Do task ${i + 1}`,
      { value: 1 + (i % 5), unit: i % 3 ? 'pd' : 'ph' }));
    count++;
  }
  return tree;
}
