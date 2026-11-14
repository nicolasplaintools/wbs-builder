// Arrow-key navigation over the visible nodes of the chart.
import { element, node, parentOf, type Tree } from '../model/tree.js';
import type { LayoutResult } from '../layout/layout.js';

type Step = { select: string } | { expand: string } | null;

// among the visible activities of one work package: up goes to the previous one, then the package itself
function navigateActivity(tree: Tree, result: LayoutResult, id: string, key: string): Step {
  const parent = parentOf(tree, id)!;
  const siblings = element(tree, parent).children.filter((i) => result.nodes.has(i));
  const i = siblings.indexOf(id);
  if (key === 'ArrowUp') {
    return { select: i > 0 ? siblings[i - 1] : parent };
  }
  if (key === 'ArrowDown') {
    return i < siblings.length - 1 ? { select: siblings[i + 1] } : null;
  }
  return null;
}

// the neighbour on the same level, in left-to-right order
function neighbourOnLevel(result: LayoutResult, id: string, key: string): Step {
  const me = result.nodes.get(id);
  if (!me) {
    return null;
  }
  const row = [...result.nodes.values()].filter((p) => p.kind !== 'activity'
    && p.level === me.level).sort((a, b) => a.x - b.x);
  const j = row.findIndex((p) => p.id === id) + (key === 'ArrowLeft' ? -1 : 1);
  return row[j] ? { select: row[j].id } : null;
}

// -> { select: id } | { expand: id } | null
//   Up: parent (activities: the previous activity, then the work package)
//   Down: first visible child (a collapsed node expands first); activities: the next activity
//   Left / Right: the neighbour on the same level (elements only)
export function navigate(tree: Tree, result: LayoutResult, id: string, key: string): Step {
  if (key === 'Home') {
    return { select: tree.rootId };
  }
  const n = node(tree, id);
  if (n.type === 'activity') {
    return navigateActivity(tree, result, id, key);
  }

  if (key === 'ArrowUp') {
    const parent = parentOf(tree, id);
    return parent ? { select: parent } : null;
  }
  if (key === 'ArrowDown') {
    if (n.collapsed && n.children.length) {
      return { expand: id };
    }
    const first = n.children.find((i) => result.nodes.has(i));
    return first ? { select: first } : null;
  }
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    return neighbourOnLevel(result, id, key);
  }
  return null;
}
