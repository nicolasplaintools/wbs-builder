// Collapse / expand by level. "Level" counts WBS elements only (project = 1); activities have no level.
import { level, node, setCollapsed } from './tree.js';

// visible elements with their level; an element is visible when no ancestor is collapsed
function visibleElements(tree) {
  const out = [];
  const walk = (id) => {
    const n = node(tree, id);
    out.push({ n, level: level(tree, id) });
    if (n.collapsed) return;
    for (const c of n.children) if (node(tree, c).type === 'element') walk(c);
  };
  walk(tree.rootId);
  return out;
}

const elementChildren = (tree, n) => n.children.filter((c) => node(tree, c).type === 'element');

export function maxDepth(tree) {
  let d = 1;
  const walk = (id, l) => {
    d = Math.max(d, l);
    for (const c of elementChildren(tree, node(tree, id))) walk(c, l + 1);
  };
  walk(tree.rootId, 1);
  return d;
}

export const visibleDepth = (tree) => Math.max(...visibleElements(tree).map((v) => v.level));

// hides the deepest visible level by collapsing the level above; stops at root + direct children
export function collapseOneLevel(tree) {
  const depth = visibleDepth(tree);
  if (depth <= 2) return false;
  for (const v of visibleElements(tree)) {
    if (v.level === depth - 1 && elementChildren(tree, v.n).length) setCollapsed(tree, v.n.id, true);
  }
  return true;
}

// shows the next hidden level: opens the shallowest collapsed nodes that have child elements
export function expandOneLevel(tree) {
  const hidden = visibleElements(tree).filter((v) => v.n.collapsed && elementChildren(tree, v.n).length);
  if (!hidden.length) return false;
  const top = Math.min(...hidden.map((v) => v.level));
  for (const v of hidden) if (v.level === top) setCollapsed(tree, v.n.id, false);
  return true;
}
