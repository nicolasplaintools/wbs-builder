// Where would a dragged node land? Pure: takes the layout and a world-space point.
import { canMove, element, node, parentOf, type Tree, type WbsNode } from '../../model/tree.js';
import type { LayoutResult, Placed } from '../../layout/layout.js';
import { ACT, ELEM } from '../../model/vocab.js';

export type Indicator =
  | { type: 'box'; x: number; y: number; w: number; h: number }
  | { type: 'hbar'; x: number; y: number; w: number }
  | { type: 'vbar'; x: number; y: number; h: number };
export interface DropTarget {
  ok: boolean; reason: string | undefined; mode: 'into' | 'before' | 'after'; targetId: string; parentId: string;
  index: number; noop: boolean; indicator: Indicator;
}

// -> null (nothing under the pointer) or
//    { ok, reason, mode: 'into'|'before'|'after', targetId, parentId, index, noop, indicator }
// `index` is the position among the new parent's children after the dragged node is taken out,
// exactly what the move command expects.
const REACH = 60; // world px beside a package that still count as aiming at it

function boxUnder(result: LayoutResult, wx: number, wy: number): Placed | null {
  for (const p of result.nodes.values()) {
    if (wx >= p.x && wx <= p.x + p.w && wy >= p.y && wy <= p.y + p.h) {
      return p;
    }
  }
  return null;
}

// In the gap beside a package (or past the end of a row) the pointer still means "before" or "after" the nearest one,
// so a package can be dropped on the left of the first sibling or between two siblings without aiming at a box edge.
function packageBeside(tree: Tree, result: LayoutResult, wx: number, wy: number): Placed | null {
  let hit: Placed | null = null;
  let best = Infinity;
  for (const p of result.nodes.values()) {
    if (p.kind === ACT || p.id === tree.rootId || wy < p.y || wy > p.y + p.h) {
      continue;
    }
    const d = Math.max(p.x - wx, wx - (p.x + p.w), 0);
    if (d <= REACH && d < best) {
      best = d; hit = { ...p, side: wx < p.x + p.w / 2 ? 'before' : 'after' };
    }
  }
  return hit;
}

// Anything under the pointer is a drop INTO that package (as its last child). Only activities reorder among
// themselves, by the half of the box the pointer is in, and only the gap beside a package means "next to it".
function dropMode(hit: Placed, dragged: WbsNode, ry: number): DropTarget['mode'] {
  if (hit.kind === ACT) {
    return dragged.type === ACT ? (ry < 0.5 ? 'before' : 'after') : 'into';
  }
  return hit.side ?? 'into';
}

function dropSlot(tree: Tree, hit: Placed, mode: DropTarget['mode'], draggedId: string):
  { parentId: string; index: number } {
  if (mode === 'into') {
    // an activity target has no children: the move is refused by the caller
    return { parentId: hit.id, index: (node(tree, hit.id).children ?? []).filter((c) => c !== draggedId).length };
  }
  const parentId = parentOf(tree, hit.id)!;
  const siblings = element(tree, parentId).children.filter((c) => c !== draggedId);
  return { parentId, index: siblings.indexOf(hit.id) + (mode === 'after' ? 1 : 0) };
}

function indicatorFor(hit: Placed, mode: DropTarget['mode'], ry: number): Indicator {
  if (mode === 'into') {
    return { type: 'box', x: hit.x, y: hit.y, w: hit.w, h: hit.h };
  }
  if (hit.kind === ACT) {
    return { type: 'hbar', x: hit.x, y: ry < 0.5 ? hit.y - 5 : hit.y + hit.h + 5, w: hit.w };
  }
  return { type: 'vbar', x: mode === 'before' ? hit.x - 12 : hit.x + hit.w + 12, y: hit.y, h: hit.h };
}

// the target under the world point `at`, or null
export function dropTarget(tree: Tree, result: LayoutResult, draggedId: string,
  [wx, wy]: readonly [number, number]): DropTarget | null {
  const dragged = node(tree, draggedId);
  const hit = boxUnder(result, wx, wy) ?? (dragged.type === ELEM ? packageBeside(tree, result, wx, wy) : null);
  if (!hit || hit.id === draggedId) {
    return null;
  }

  const ry = (wy - hit.y) / hit.h;
  const mode = dropMode(hit, dragged, ry);
  const { parentId, index } = dropSlot(tree, hit, mode, draggedId);

  const check = canMove(tree, draggedId, parentId);
  const noop = check.ok && parentOf(tree, draggedId) === parentId
    && (node(tree, parentId).children ?? []).indexOf(draggedId) === index;

  return { ok: check.ok, reason: check.ok ? undefined : check.reason, mode, targetId: hit.id, parentId, index, noop,
    indicator: indicatorFor(hit, mode, ry) };
}
