// Arrow-key navigation over the visible nodes of the chart.
import { element, node, parentOf, type Tree } from '../../model/tree.js';
import type { LayoutResult } from '../../layout/layout.js';
import { ACT } from '../../model/vocab.js';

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
  const row = [...result.nodes.values()].filter((p) => p.kind !== ACT
    && p.level === me.level).sort((a, b) => a.x - b.x);
  const j = row.findIndex((p) => p.id === id) + (key === 'ArrowLeft' ? -1 : 1);
  return row[j] ? { select: row[j].id } : null;
}

function stepUp(tree: Tree, _result: LayoutResult, id: string): Step {
  const parent = parentOf(tree, id);
  return parent ? { select: parent } : null;
}

function stepDown(tree: Tree, result: LayoutResult, id: string): Step {
  const n = element(tree, id);
  if (n.collapsed && n.children.length) {
    return { expand: id };
  }
  const first = n.children.find((i) => result.nodes.has(i));
  return first ? { select: first } : null;
}

const sideways = (_tree: Tree, result: LayoutResult, id: string, key: string): Step =>
  neighbourOnLevel(result, id, key);

const ELEMENT_STEPS: Record<string, (tree: Tree, result: LayoutResult, id: string, key: string) => Step> = {
  ArrowUp: stepUp,
  ArrowDown: stepDown,
  ArrowLeft: sideways,
  ArrowRight: sideways,
};

// -> { select: id } | { expand: id } | null
//   Up: parent (activities: the previous activity, then the work package)
//   Down: first visible child (a collapsed node expands first); activities: the next activity
//   Left / Right: the neighbour on the same level (elements only)
export function navigate(tree: Tree, result: LayoutResult, id: string, key: string): Step {
  if (key === 'Home') {
    return { select: tree.rootId };
  }
  if (node(tree, id).type === ACT) {
    return navigateActivity(tree, result, id, key);
  }
  const step = Object.hasOwn(ELEMENT_STEPS, key) ? ELEMENT_STEPS[key] : undefined;
  return step ? step(tree, result, id, key) : null;
}
