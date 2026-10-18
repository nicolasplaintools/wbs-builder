// Where would a dragged node land? Pure: takes the layout and a world-space point.
import { canMove, node, parentOf } from '../model/tree.js';

// -> null (nothing under the pointer) or
//    { ok, reason, mode: 'into'|'before'|'after', targetId, parentId, index, noop, indicator }
// `index` is the position among the new parent's children after the dragged node is taken out,
// exactly what the move command expects.
const REACH = 60; // world px beside a package that still count as aiming at it

export function dropTarget(tree, result, draggedId, wx, wy) {
  let hit = null;
  for (const p of result.nodes.values()) {
    if (wx >= p.x && wx <= p.x + p.w && wy >= p.y && wy <= p.y + p.h) { hit = p; break; }
  }
  // In the gap beside a package (or past the end of a row) the pointer still means "before" or "after" the nearest one,
  // so a package can be dropped on the left of the first sibling or between two siblings without aiming at a box edge.
  if (!hit) {
    let best = Infinity;
    for (const p of result.nodes.values()) {
      if (p.kind === 'activity' || wy < p.y || wy > p.y + p.h) continue;
      const d = wx < p.x ? p.x - wx : wx > p.x + p.w ? wx - (p.x + p.w) : 0;
      if (d <= REACH && d < best) { best = d; hit = { ...p, side: wx < p.x + p.w / 2 ? 'before' : 'after' }; }
    }
  }
  if (!hit || hit.id === draggedId) return null;

  const dragged = node(tree, draggedId);
  const rx = (wx - hit.x) / hit.w;
  const ry = (wy - hit.y) / hit.h;

  let mode;
  if (hit.kind === 'activity') mode = dragged.type === 'activity' ? (ry < 0.5 ? 'before' : 'after') : 'into';
  else if (dragged.type === 'activity') mode = 'into';
  else if (hit.id === tree.rootId) mode = 'into';
  else if (hit.side) mode = hit.side;
  else mode = rx < 0.25 ? 'before' : rx > 0.75 ? 'after' : 'into';

  // where the node would land for a given mode
  const place = (m) => {
    if (m === 'into') {
      const parentId = hit.id;
      return { parentId, index: (node(tree, parentId).children ?? []).filter((c) => c !== draggedId).length };
    }
    const parentId = parentOf(tree, hit.id);
    const siblings = node(tree, parentId).children.filter((c) => c !== draggedId);
    return { parentId, index: siblings.indexOf(hit.id) + (m === 'after' ? 1 : 0) };
  };

  let { parentId, index } = place(mode);
  // A package dropped on the middle of one that cannot take packages (a work package) is meant as
  // "next to it": use the side of the box the pointer is on instead of refusing.
  if (mode === 'into' && dragged.type === 'element' && hit.kind !== 'activity' && hit.id !== tree.rootId && !canMove(tree, draggedId, parentId).ok) {
    mode = rx < 0.5 ? 'before' : 'after';
    ({ parentId, index } = place(mode));
  }

  const check = canMove(tree, draggedId, parentId);
  const from = parentOf(tree, draggedId);
  const noop = check.ok && from === parentId && node(tree, parentId).children.indexOf(draggedId) === index;

  const indicator =
    mode === 'into' ? { type: 'box', x: hit.x, y: hit.y, w: hit.w, h: hit.h }
    : hit.kind === 'activity' ? { type: 'hbar', x: hit.x, y: ry < 0.5 ? hit.y - 5 : hit.y + hit.h + 5, w: hit.w }
    : { type: 'vbar', x: mode === 'before' ? hit.x - 12 : hit.x + hit.w + 12, y: hit.y, h: hit.h };

  return { ok: check.ok, reason: check.reason, mode, targetId: hit.id, parentId, index, noop, indicator };
}
