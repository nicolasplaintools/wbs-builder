// Arrow-key navigation over the visible nodes of the chart.
import { element, node, parentOf, type Tree } from '../model/tree.js';
import type { LayoutResult } from '../layout/layout.js';

// -> { select: id } | { expand: id } | null
//   Up: parent (activities: the previous activity, then the work package)
//   Down: first visible child (a collapsed node expands first); activities: the next activity
//   Left / Right: the neighbour on the same level (elements only)
export function navigate(tree: Tree, result: LayoutResult, id: string,
  key: string): { select: string } | { expand: string } | null {
  const visible = (i: string) => result.nodes.has(i);
  const n = node(tree, id);
  const parent = parentOf(tree, id);

  if (key === 'Home') return { select: tree.rootId };

  if (n.type === 'activity') {
    const siblings = element(tree, parent!).children.filter(visible);
    const i = siblings.indexOf(id);
    if (key === 'ArrowUp') return { select: (i > 0 ? siblings[i - 1] : parent)! };
    if (key === 'ArrowDown') return i < siblings.length - 1 ? { select: siblings[i + 1] } : null;
    return null;
  }

  if (key === 'ArrowUp') return parent ? { select: parent } : null;
  if (key === 'ArrowDown') {
    if (n.collapsed && n.children.length) return { expand: id };
    const first = n.children.find(visible);
    return first ? { select: first } : null;
  }
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const me = result.nodes.get(id);
    if (!me) return null;
    const row = [...result.nodes.values()].filter((p) => p.kind !== 'activity'
      && p.level === me.level).sort((a, b) => a.x - b.x);
    const j = row.findIndex((p) => p.id === id) + (key === 'ArrowLeft' ? -1 : 1);
    return row[j] ? { select: row[j].id } : null;
  }
  return null;
}
