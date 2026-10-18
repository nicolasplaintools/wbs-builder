// layout(tree, options) -> positions. Pure: no DOM, no state; run after every change.
// WBS elements are laid out top-down by level (tidy tree); activities stack under their work package.
import { hierarchy, tree as d3tree } from 'd3-hierarchy';
import { kind, node } from '../model/tree.js';

export const DEFAULTS = {
  elementWidth: 180,
  activityWidth: 160,
  hGap: 24,         // horizontal gap between sibling slots
  vGap: 48,         // vertical gap between levels
  activityGap: 6,   // gap between a work package and its first activity, and between activities
  lineHeight: 17,
  charWidth: 6,     // average glyph width of 13 px Plex Sans Condensed, for the default estimator
  maxLines: 3,
  showActivities: true,
  rootId: null,     // lay out only this branch (used by "Print this branch")
};

// default text-fit estimate; the view can pass a real measurer through options.measureLines
export function estimateLines(text, maxChars, maxLines) {
  const lines = [];
  let cur = '';
  for (let word of text.split(/\s+/).filter(Boolean)) {
    while (word.length > maxChars) {
      if (cur) { lines.push(cur); cur = ''; }
      lines.push(word.slice(0, maxChars));
      word = word.slice(maxChars);
    }
    if (!cur) cur = word;
    else if (cur.length + 1 + word.length <= maxChars) cur += ' ' + word;
    else { lines.push(cur); cur = word; }
  }
  if (cur) lines.push(cur);
  return Math.min(Math.max(lines.length, 1), maxLines);
}

const ELEMENT_PAD = 10;
const ACTIVITY_INSET = 10 + 4 + 44; // left pad + accent bar + effort column

export function layout(tree, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const count = o.measureLines ?? ((text, widthPx) => estimateLines(text, Math.floor(widthPx / o.charWidth), o.maxLines));
  const rootId = o.rootId ?? tree.rootId;

  const elementHeight = (n) => 8 + 15 + 2 + count(n.name, o.elementWidth - 2 * ELEMENT_PAD) * o.lineHeight + 8;
  const activityHeight = (n) => 8 + count(n.name, o.activityWidth - ACTIVITY_INSET) * o.lineHeight + 8;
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
  const rowTop = [];
  rowHeight.reduce((top, rh, i) => { rowTop[i] = top; return top + rh + o.vGap; }, 0);

  const nodes = new Map();
  const edges = [];
  const placeActivities = (n, cx, bottom) => {
    let y = bottom + o.activityGap;
    for (const a of n.children) {
      const act = node(tree, a);
      const ah = activityHeight(act);
      nodes.set(a, { id: a, kind: 'activity', x: cx - o.activityWidth / 2, y, w: o.activityWidth, h: ah, level: null, hidden: 0 });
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
    if (showActs) placeActivities(n, cx, y + hgt);
    if (d.parent) {
      const px = d.parent.x + shift;
      const pBottom = rowTop[d.parent.depth] + elementHeight(node(tree, d.parent.data));
      const mid = pBottom + o.vGap / 2;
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
