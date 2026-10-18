// The printable chart: the same layout as on screen, drawn black on white with explicit attributes
// (svg2pdf does not resolve CSS variables), cut into one small SVG per sheet.
import { codes } from '../model/numbering.js';
import { rollup } from '../model/rollup.js';
import { node } from '../model/tree.js';
import { ACTIVITY_BAR, ACTIVITY_INSET, ELEMENT_PAD, HEADER_HEIGHT, layout } from '../layout/layout.js';
import { wrapText } from '../layout/text.js';
import { fmtEffort, fmtTotal } from '../view/format.js';

export const FONT = 'PlexCond';
const INK = '#000';
const MUTED = '#444';
const EDGE = '#555';
const SOFT = '#999';
const LINE_HEIGHT = 17;
const MAX_LINES = 3;
const SMALL_CHAR = 6.4;

// what each print option puts on the page
export const CONTENT = {
  full: { label: 'WBS with activities and effort', activities: true, totals: true },
  effort: { label: 'WBS with effort, no activities', activities: false, totals: true },
  names: { label: 'Names and codes only', activities: false, totals: false },
};

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v) => Math.round(v * 100) / 100;

// rootId lays out one branch; collapsed nodes stay collapsed, exactly as on screen
export function buildPrintModel(tree, { rootId = tree.rootId, content = 'full', measureText } = {}) {
  const mode = CONTENT[content];
  const result = layout(tree, { rootId, showActivities: mode.activities, measureText });
  const totals = rollup(tree);
  const code = codes(tree);
  const { displayUnit, hoursPerDay } = tree.settings;
  const measure = measureText ?? ((s) => s.length * 6);

  const nodes = [...result.nodes.values()].map((p) => {
    const n = node(tree, p.id);
    const isAct = p.kind === 'activity';
    const t = totals.get(p.id);
    const textW = p.w - (isAct ? ACTIVITY_INSET : 2 * ELEMENT_PAD);
    return {
      p, n, isAct,
      code: code.get(p.id),
      lines: wrapText(n.name, textW, measure, MAX_LINES),
      total: !mode.totals ? '' : isAct ? fmtEffort(n.effort) : fmtTotal(t.hours, displayUnit, hoursPerDay),
      rough: mode.totals && !isAct && p.kind === 'planningPackage' && t.rough,
      incomplete: mode.totals && !isAct && t.incomplete,
    };
  });
  return { content, mode, result, nodes, edges: result.edges, bounds: { width: result.width, height: result.height }, rootId };
}

// a node as shapes (SVG source) and texts ({ x, y, size, fill, str, anchor } in chart pixels).
// svg2pdf is slow per <text>, so the PDF draws the texts itself from this list; tileSvg can still
// include them (texts: true) so the SVG alone stays a complete picture.
function nodeParts(it) {
  if (it.parts) return it.parts;
  const { p, n } = it;
  const k = p.kind;
  const rect = {
    project: { fill: '#E6E6E6', stroke: INK, sw: 2 },
    summary: { fill: '#fff', stroke: EDGE, sw: 1.25 },
    workPackage: { fill: '#fff', stroke: EDGE, sw: 2 },
    planningPackage: { fill: 'none', stroke: EDGE, sw: 1.25, dash: '5 3' },
    activity: { fill: '#fff', stroke: SOFT, sw: 1 },
  }[k];
  const pad = it.isAct ? ACTIVITY_BAR + ELEMENT_PAD : ELEMENT_PAD;
  const texts = [];
  const text = (x, y, size, fill, str, anchor = 'start') => texts.push({ x: p.x + x, y: p.y + y, size, fill, str, anchor });

  const shapes = [`<g transform="translate(${num(p.x)} ${num(p.y)})">`];
  shapes.push(`<rect width="${p.w}" height="${p.h}" rx="${it.isAct ? 4 : 6}" fill="${rect.fill}" stroke="${rect.stroke}" stroke-width="${rect.sw}"${rect.dash ? ` stroke-dasharray="${rect.dash}"` : ''}/>`);
  if (it.isAct) shapes.push(`<rect width="${ACTIVITY_BAR}" height="${p.h}" fill="${INK}"/>`);
  text(pad, 19, 11.5, MUTED, it.code);
  if (it.total) {
    const label = (it.rough ? 'rough ' : '') + it.total;
    text(p.w - ELEMENT_PAD, 19, 11.5, it.isAct ? INK : MUTED, label, 'end');
    if (it.incomplete) {
      const cx = p.w - ELEMENT_PAD - label.length * SMALL_CHAR - 10;
      shapes.push(`<circle cx="${num(cx)}" cy="14" r="6" fill="none" stroke="${INK}" stroke-width="1.25"/>`);
      text(num(cx), 17.5, 10, INK, '!', 'middle');
    }
  }
  it.lines.forEach((line, i) => text(pad, 8 + HEADER_HEIGHT + 2 + i * LINE_HEIGHT + 13, 13, INK, line));
  if (p.hidden) { // a collapsed node shows how many nodes it hides
    const label = `+${p.hidden}`;
    const w = Math.max(18, label.length * 7 + 10);
    shapes.push(`<rect x="${num(p.w / 2 - w / 2)}" y="${p.h - 8}" width="${w}" height="16" rx="8" fill="#fff" stroke="${EDGE}" stroke-width="1.25"/>`);
    text(num(p.w / 2), p.h + 4, 11, INK, label, 'middle');
  }
  shapes.push('</g>');
  it.parts = { shapes: shapes.join(''), texts };
  return it.parts;
}

const textSvg = (t) =>
  `<text x="${num(t.x)}" y="${num(t.y)}" font-family="${FONT}" font-size="${t.size}" fill="${t.fill}"${t.anchor === 'start' ? '' : ` text-anchor="${t.anchor}"`}>${esc(t.str)}</text>`;

const hits = (rect, x, y, w, h, slack = 14) =>
  x < rect.x + rect.w + slack && x + w > rect.x - slack && y < rect.y + rect.h + slack && y + h > rect.y - slack;

// SVG source for one sheet: only what touches the tile, viewBox = the tile's part of the chart
export function tileSvg(model, rect, { texts = true } = {}) {
  const body = [];
  for (const e of model.edges) {
    const xs = e.points.map((q) => q[0]);
    const ys = e.points.map((q) => q[1]);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    if (hits(rect, x, y, Math.max(...xs) - x, Math.max(...ys) - y, 2)) {
      body.push(`<polyline points="${e.points.map((q) => q.map(num).join(',')).join(' ')}" fill="none" stroke="${EDGE}" stroke-width="1.25"/>`);
    }
  }
  for (const it of model.nodes) {
    if (!hits(rect, it.p.x, it.p.y, it.p.w, it.p.h)) continue;
    const parts = nodeParts(it);
    body.push(parts.shapes);
    if (texts) body.push(...parts.texts.map(textSvg));
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${num(rect.w)}" height="${num(rect.h)}" viewBox="${num(rect.x)} ${num(rect.y)} ${num(rect.w)} ${num(rect.h)}">${body.join('')}</svg>`;
}

// the texts that touch the tile, in chart pixels
export function tileTexts(model, rect) {
  const out = [];
  for (const it of model.nodes) {
    if (hits(rect, it.p.x, it.p.y, it.p.w, it.p.h)) out.push(...nodeParts(it).texts);
  }
  return out;
}
