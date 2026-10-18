// layout(tree, options) -> positions. Pure: no DOM, no state; run after every change.
// WBS elements are laid out top-down by level (tidy tree); activities stack under their work package.
import { hierarchy, tree as d3tree } from 'd3-hierarchy';
import { kind, node } from '../model/tree.js';
import { wrapText } from './text.js';

export const DEFAULTS = {
  elementWidth: 180,
  activityWidth: 160,
  hGap: 24,         // horizontal gap between sibling slots
  vGap: 48,         // vertical gap between levels
  activityGap: 10,  // gap between a work package and its first activity, and between activities
  lineHeight: 17,
  charWidth: 6,     // average glyph width of 13 px Plex Sans Condensed, for the default measurer
  maxLines: 3,
  showActivities: true,
  rootId: null,     // lay out only this branch (used by "Print this branch")
};

// character-count estimate used when no real text measurer is given (tests, Node)
export const estimateLines = (text, maxChars, maxLines) =>
  wrapText(text, maxChars, (str) => str.length, maxLines).length;

// geometry shared with the renderers
export const ELEMENT_PAD = 10;
export const ACTIVITY_BAR = 4;
export const ACTIVITY_INSET = 2 * ELEMENT_PAD + ACTIVITY_BAR; // text width = node width - inset
export const HEADER_HEIGHT = 15; // code + total row
export const nodeHeight = (lines, lineHeight) => 8 + HEADER_HEIGHT + 2 + lines * lineHeight + 8;

export function layout(tree, options = {}) {
  const o = { ...DEFAULTS, ...options };
  // options.measureText(str) -> px lets the view use the real font; the default is a per-character estimate
  const measureText = o.measureText ?? ((str) => str.length * o.charWidth);
  const count = (text, widthPx) => wrapText(text, widthPx, measureText, o.maxLines).length;
  const rootId = o.rootId ?? tree.rootId;

  const elementHeight = (n) => nodeHeight(count(n.name, o.elementWidth - 2 * ELEMENT_PAD), o.lineHeight);
  const activityHeight = (n) => nodeHeight(count(n.name, o.activityWidth - ACTIVITY_INSET), o.lineHeight);
  const elementKids = (n) => (n.collapsed ? [] : n.children.filter((c) => node(tree, c).type === 'element'));

  // x: tidy tree over visible elements, every slot as wide as an element plus the gap
  const h = hierarchy(rootId, (id) => elementKids(node(tree, id)));
  d3tree().nodeSize([o.elementWidth + o.hGap, 1]).separation(() => 1)(h);
  let minX = Infinity;
  h.each((d) => { minX = Math.min(minX, d.x); });
  const shift = o.elementWidth / 2 - minX;

  // y: one row per level, as tall as its tallest element
  const rowHeight = [];
  h.each((d) => {
    rowHeight[d.depth] = Math.max(rowHeight[d.depth] ?? 0, elementHeight(node(tree, d.data)));
  });
  // A work package's activities hang below it, in the rows of other branches. A row that has a node
  // in the activities' column must start below them, so nothing ever overlaps.
  const hasActs = (n) => o.showActivities && !n.collapsed && n.children.length > 0 && node(tree, n.children[0]).type === 'activity';
  const stackHeight = (n) => n.children.reduce((sum, a) => sum + activityHeight(node(tree, a)) + o.activityGap, 0);
  const byDepth = [];
  h.each((d) => { (byDepth[d.depth] ??= []).push(d); });
  const rowTop = [];
  byDepth.forEach((row, r) => {
    let top = r === 0 ? 0 : rowTop[r - 1] + rowHeight[r - 1] + o.vGap;
    for (let dd = 0; dd < r; dd++) {
      for (const wp of byDepth[dd]) {
        const wn = node(tree, wp.data);
        if (!hasActs(wn)) continue;
        const left = wp.x + shift - o.elementWidth / 2;
        const clash = row.some((q) => { const qx = q.x + shift - o.elementWidth / 2; return qx < left + o.activityWidth + o.hGap && left < qx + o.elementWidth + o.hGap; });
        if (clash) top = Math.max(top, rowTop[dd] + elementHeight(wn) + o.activityGap + stackHeight(wn) + o.vGap);
      }
    }
    rowTop[r] = top;
  });

  const nodes = new Map();
  const edges = [];
  const placeActivities = (n, left, bottom) => {
    let y = bottom + o.activityGap;
    for (const a of n.children) {
      const act = node(tree, a);
      const ah = activityHeight(act);
      nodes.set(a, { id: a, kind: 'activity', x: left, y, w: o.activityWidth, h: ah, level: null, hidden: 0 });
      y += ah + o.activityGap;
    }
  };

  const hiddenBelow = (n) => {
    let c = 0;
    const walk = (id) => {
      const m = node(tree, id);
      if (m.type === 'activity') { if (o.showActivities) c++; return; }
      c++;
      m.children.forEach(walk);
    };
    n.children.forEach(walk);
    return c;
  };

  h.each((d) => {
    const n = node(tree, d.data);
    const cx = d.x + shift;
    const hgt = elementHeight(n);
    const y = rowTop[d.depth];
    const k = kind(tree, d.data);
    const showActs = o.showActivities && !n.collapsed && n.children.length && node(tree, n.children[0]).type === 'activity';
    nodes.set(d.data, {
      id: d.data, kind: k, x: cx - o.elementWidth / 2, y, w: o.elementWidth, h: hgt, level: d.depth + 1,
      hidden: n.collapsed ? hiddenBelow(n) : 0,
      collapsible: n.children.length > 0,
    });
    if (showActs) placeActivities(n, cx - o.elementWidth / 2, y + hgt); // flush with the parent's left edge
    if (d.parent) {
      const px = d.parent.x + shift;
      const pBottom = rowTop[d.parent.depth] + elementHeight(node(tree, d.parent.data));
      const mid = y - o.vGap / 2; // the bus runs just above the child row, below any activities hanging in between
      edges.push({ from: d.parent.data, to: d.data, points: [[px, pBottom], [px, mid], [cx, mid], [cx, y]] });
    }
  });

  let width = 0;
  let height = 0;
  for (const p of nodes.values()) {
    width = Math.max(width, p.x + p.w);
    height = Math.max(height, p.y + p.h);
  }
  return { nodes, edges, width, height };
}
