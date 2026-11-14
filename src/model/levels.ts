// Collapse / expand by level. "Level" counts WBS elements only (project = 1); activities have no level.
import { level, node, setCollapsed, type ElementNode, type Tree } from './tree.js';
import { element } from './tree.js';
import { ELEM } from './vocab.js';

// visible elements with their level; an element is visible when no ancestor is collapsed
function visibleElements(tree: Tree): { n: ElementNode; level: number }[] {
  const out: { n: ElementNode; level: number }[] = [];
  const walk = (id: string) => {
    const n = element(tree, id);
    out.push({ n, level: level(tree, id) });
    if (n.collapsed) {
      return;
    }
    for (const c of n.children) {
      if (node(tree, c).type === ELEM) {
        walk(c);
      }
    }
  };
  walk(tree.rootId);
  return out;
}

const elementChildren = (tree: Tree,
  n: ElementNode): string[] => n.children.filter((c) => node(tree, c).type === ELEM);

export function maxDepth(tree: Tree): number {
  let d = 1;
  const walk = (id: string, l: number) => {
    d = Math.max(d, l);
    for (const c of elementChildren(tree, element(tree, id))) {
      walk(c, l + 1);
    }
  };
  walk(tree.rootId, 1);
  return d;
}

export const visibleDepth = (tree: Tree): number => Math.max(...visibleElements(tree).map((v) => v.level));

// hides the deepest visible level by collapsing the level above; stops at root + direct children
export function collapseOneLevel(tree: Tree): boolean {
  const depth = visibleDepth(tree);
  if (depth <= 2) {
    return false;
  }
  for (const v of visibleElements(tree)) {
    if (v.level === depth - 1 && elementChildren(tree, v.n).length) {
      setCollapsed(tree, v.n.id, true);
    }
  }
  return true;
}

// shows the next hidden level: opens the shallowest collapsed nodes that have child elements
export function expandOneLevel(tree: Tree): boolean {
  const hidden = visibleElements(tree).filter((v) => v.n.collapsed && elementChildren(tree, v.n).length);
  if (!hidden.length) {
    return false;
  }
  const top = Math.min(...hidden.map((v) => v.level));
  for (const v of hidden) {
    if (v.level === top) {
      setCollapsed(tree, v.n.id, false);
    }
  }
  return true;
}
