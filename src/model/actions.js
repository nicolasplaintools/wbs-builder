// High-level editing operations used by the UI: each is one undo step.
import {
  addActivity, addElement, composite, move, remove, rename, setEffort, setRough,
} from './commands.js';
import { rollup } from './rollup.js';
import { ModelError, canSetRough, cleanName, kind, node, parentOf, setCollapsed, subtreeIds } from './tree.js';

export const NEW_ELEMENT_NAME = 'New element';
export const NEW_ACTIVITY_NAME = 'New activity';

// adding below a collapsed node opens it so the new node is visible
export function addChildElement(history, parentId) {
  const id = history.execute(addElement(parentId, NEW_ELEMENT_NAME)).id; // a refused add leaves the view as it was
  setCollapsed(history.tree, parentId, false);
  return id;
}

export function addChildActivity(history, parentId) {
  const id = history.execute(addActivity(parentId, NEW_ACTIVITY_NAME)).id;
  setCollapsed(history.tree, parentId, false);
  return id;
}

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// fields: { name?, effort? (activities only), rough? (planning packages only: the rest take their effort from below) };
// undefined = leave alone, effort / rough null = clear. An empty name is ignored (the old name stays). Returns true if anything changed.
export function editNode(history, id, { name, effort, rough } = {}) {
  const t = history.tree;
  const n = node(t, id);
  const cmds = [];
  const trimmed = typeof name === 'string' ? cleanName(name) : '';
  if (trimmed && trimmed !== n.name) cmds.push(rename(id, trimmed));
  if (effort !== undefined && n.type === 'activity' && !same(effort, n.effort)) cmds.push(setEffort(id, effort));
  if (rough !== undefined && canSetRough(t, id) && !same(rough, n.roughEffort)) cmds.push(setRough(id, rough));
  if (!cmds.length) return false;
  history.execute(cmds.length === 1 ? cmds[0] : composite('Edit', cmds));
  return true;
}

// what a delete takes with it: node count (the node included) and total effort in hours
export function subtreeSummary(tree, id) {
  return { nodes: subtreeIds(tree, id).length, hours: rollup(tree).get(id).hours };
}

// returns the id to select afterwards: the next sibling, else the previous one, else the parent
export function deleteNode(history, id) {
  const parent = parentOf(history.tree, id);
  const siblings = node(history.tree, parent).children;
  const i = siblings.indexOf(id);
  const after = siblings[i + 1] ?? siblings[i - 1] ?? parent;
  history.execute(remove(id));
  return after;
}

// move among siblings by delta (-1 earlier, +1 later); false at the ends
export function reorder(history, id, delta) {
  const parent = parentOf(history.tree, id);
  if (!parent) return false;
  const siblings = node(history.tree, parent).children;
  const to = siblings.indexOf(id) + delta;
  if (to < 0 || to >= siblings.length) return false;
  history.execute(move(id, parent, to));
  return true;
}

// paste a cut node as the last child of target; throws ModelError if the move is refused
export function pasteAsChild(history, id, targetId) {
  const siblings = node(history.tree, targetId).children ?? [];
  const index = siblings.filter((c) => c !== id).length;
  history.execute(move(id, targetId, index));
}

export { ModelError };
