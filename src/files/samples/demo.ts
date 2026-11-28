import { History, addActivity, addElement } from '../../model/edit-commands/commands.js';
import { createTree, type Tree } from '../../model/tree.js';
import { PD, PH } from '../../model/vocab.js';

const ELEMENT_SHARE = 0.15; // of the nodes are elements, the rest activities
const CHILDREN = 4; // per element
const EFFORT_STEPS = 5; // efforts cycle through 1..5
const HOURS_EVERY = 3; // every third activity is estimated in hours

// ~n-node tree for performance checks: elements with 4 children each, activities on the leaves
export function demoTree(n = 500): Tree {
  const tree = createTree('Demo project');
  const h = new History(tree, { limit: 1 });
  const elements: string[] = [tree.rootId];
  let count = 2;
  while (count < n * ELEMENT_SHARE) {
    const i = count - 2;
    elements.push(h.execute(addElement(elements[Math.floor(i / CHILDREN)], `Deliverable ${i + 1}`)).id!);
    count++;
  }
  const leaves = elements.slice(Math.ceil(elements.length / CHILDREN));
  const firstActivity = count;
  while (count < n) {
    const i = count - firstActivity;
    h.execute(addActivity(leaves[i % leaves.length], `Do task ${i + 1}`,
      { value: 1 + (i % EFFORT_STEPS), unit: i % HOURS_EVERY ? PD : PH }));
    count++;
  }
  return tree;
}
