// The printable chart: the same layout as on screen, drawn black on white with explicit attributes
// (svg2pdf does not resolve CSS variables), cut into one small SVG per sheet.
import { codes } from '../model/numbering.js';
import { progressOf, type Progress, type Status } from '../model/progress.js';
import { rollup } from '../model/rollup.js';
import { node, type Kind, type Tree, type View, type WbsNode } from '../model/tree.js';
import { ACTIVITY_BAR, ACTIVITY_INSET, CHEVRON_HEIGHT, ELEMENT_PAD, HEADER_HEIGHT, layout, type Edge, type LayoutResult,
  type Placed } from '../layout/layout.js';
import { wrapText } from '../layout/text.js';
import { fmtEffort, fmtElementTotal } from '../view/format.js';
import {
  barPieces, barRow, collapsedWidth, effortLine, overPill, overrunToken, progressUnit,
} from '../view/progress-format.js';
import { ACT, DONE, EST, PLAN, PROG, TODO, WIP } from '../model/vocab.js';
import { EFF, FULL, NAMES } from './words.js';

export const FONT = 'PlexCond';
const INK = '#000';
const MUTED = '#444';
const EDGE = '#555';
const SOFT = '#999';
const LINE_HEIGHT = 17;
const MAX_LINES = 3;
const SMALL_CHAR = 6.4;

// what each print option puts on the page
export type ContentKind = 'full' | 'effort' | 'names';
export interface ContentMode { label: string; activities: boolean; totals: boolean }
export interface PrintText {
  x: number;
  y: number;
  size: number;
  fill: string;
  str: string;
  anchor: 'start' | 'middle' | 'end';
}
export interface PrintNode {
  p: Placed; n: WbsNode; isAct: boolean; code: string; lines: string[]; total: string; incomplete: boolean;
  progress?: Progress | undefined;
  over?: string; // "+2" when the forecast is beyond the plan
  parts?: { shapes: string; texts: PrintText[] };
}
export interface PrintModel {
  content: ContentKind; view: View; mode: ContentMode; result: LayoutResult; nodes: PrintNode[]; edges: Edge[];
  bounds: { width: number; height: number }; rootId: string;
}
export interface Rect { x: number; y: number; w: number; h: number }

export const CONTENT: Record<ContentKind, ContentMode> = {
  [FULL]: { label: 'WBS with activities and effort', activities: true, totals: true },
  [EFF]: { label: 'WBS with effort, no activities', activities: false, totals: true },
  [NAMES]: { label: 'Names and codes only', activities: false, totals: false },
};

const esc = (s: unknown): string => String(s).replace(/[&<>"]/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]);
const num = (v: number): number => Math.round(v * 100) / 100;

// rootId lays out one branch; collapsed nodes stay collapsed, exactly as on screen
export interface PrintModelOptions {
  rootId?: string;
  content?: ContentKind;
  view?: View; // Progress adds bars, status marks and progress figures; sheets and tiling stay the same
  measureText?: ((s: string) => number) | undefined;
}

interface PrintCtx {
  tree: Tree;
  mode: ContentMode;
  totals: ReturnType<typeof rollup>;
  code: ReturnType<typeof codes>;
  prog: Map<string, Progress> | null;
  measure: (s: string) => number;
}

// the effort line of a node: its progress figures, or its planned effort, or nothing on a names-only print
function totalText(c: PrintCtx, p: Placed, n: WbsNode, room: number): string {
  const { displayUnit, hoursPerDay } = c.tree.settings;
  const pr = c.prog?.get(p.id);
  if (pr) {
    return effortLine(pr, progressUnit(n, displayUnit), hoursPerDay, room);
  }
  if (!c.mode.totals) {
    return '';
  }
  if (p.kind === ACT) {
    return fmtEffort(n.type === ACT ? n.effort : null);
  }
  return fmtElementTotal(p.kind, c.totals.get(p.id)!, displayUnit, hoursPerDay);
}

function printNode(c: PrintCtx, p: Placed): PrintNode {
  const n = node(c.tree, p.id);
  const { displayUnit, hoursPerDay } = c.tree.settings;
  const isAct = p.kind === ACT;
  const pr = c.prog?.get(p.id);
  const code = c.code.get(p.id)!;
  const pad = isAct ? ACTIVITY_BAR + ELEMENT_PAD : ELEMENT_PAD;
  const room = p.w - pad - ELEMENT_PAD - (code.length + 1) * SMALL_CHAR;
  return {
    p, n, isAct, code,
    lines: wrapText(n.name, p.w - (isAct ? ACTIVITY_INSET : 2 * ELEMENT_PAD), c.measure, MAX_LINES),
    total: totalText(c, p, n, room),
    incomplete: c.mode.totals && !isAct && c.totals.get(p.id)!.incomplete && !pr,
    progress: pr,
    over: pr ? overrunToken(pr, progressUnit(n, displayUnit), hoursPerDay) : '',
  };
}

export function buildPrintModel(
  tree: Tree,
  { rootId = tree.rootId, content = FULL, view = PLAN, measureText }: PrintModelOptions = {},
): PrintModel {
  const mode = CONTENT[content];
  const result = layout(tree, { rootId, showActivities: mode.activities, measureText });
  const prog = view === PROG && mode.totals ? progressOf(tree) : null; // names-only prints carry no figures
  const ctx: PrintCtx = { tree, mode, totals: rollup(tree), code: codes(tree), prog,
    measure: measureText ?? ((s) => s.length * 6) };
  const nodes = [...result.nodes.values()].map((p) => printNode(ctx, p));
  return { content, view: prog ? PROG : PLAN, mode, result, nodes, edges: result.edges,
    bounds: { width: result.width, height: Math.max(result.height, ...nodes.map(
      (it) => (it.p.hidden ? it.p.y + it.p.h + 1 + CHEVRON_HEIGHT : 0))) }, rootId };
}

const RECT_STYLE = {
  project: { fill: '#E6E6E6', stroke: INK, sw: 2 },
  summary: { fill: '#fff', stroke: EDGE, sw: 1.25 },
  workPackage: { fill: '#fff', stroke: EDGE, sw: 2 },
  planningPackage: { fill: 'none', stroke: EDGE, sw: 1.25, dash: '5 3' },
  activity: { fill: '#fff', stroke: SOFT, sw: 1 },
} as Record<Kind, { fill: string; stroke: string; sw: number; dash?: string }>;

interface TextStyle { size: number; fill: string; anchor?: PrintText['anchor'] }
interface PartsOut { shapes: string[]; text: (x: number, y: number, str: string, style: TextStyle) => void }

function boxShapes(it: PrintNode): string[] {
  const { p } = it;
  const rect = RECT_STYLE[p.kind];
  const dash = rect.dash ? ` stroke-dasharray="${rect.dash}"` : '';
  const out = [`<rect width="${p.w}" height="${p.h}" rx="${it.isAct ? 4 : 6}" fill="${rect.fill}" `
    + `stroke="${rect.stroke}" stroke-width="${rect.sw}"${dash}/>`];
  if (it.isAct) {
    out.push(`<rect width="${ACTIVITY_BAR}" height="${p.h}" fill="${INK}"/>`);
  }
  return out;
}

// black and white: outlined pieces with a solid fill
function progressBarShapes(it: PrintNode, pr: Progress, pad: number, out: PartsOut): void {
  const { p } = it;
  const w = p.w - pad - ELEMENT_PAD;
  const pieces = barPieces(pr, w);
  for (const q of pieces) {
    const [y, h] = barRow(q, pieces.length, p.h);
    const track = !q.thin && pieces.length > 1 ? '#DDD' : '#fff'; // the part beyond the plan: light gray
    out.shapes.push(`<rect x="${num(pad + q.x)}" y="${y}" width="${num(q.w)}" height="${h}" rx="${h / 2}" `
      + `fill="${track}" stroke="${INK}" stroke-width="0.75"/>`);
    if (q.fill > 0) {
      out.shapes.push(`<rect x="${num(pad + q.x)}" y="${y}" width="${num(q.fill)}" height="${h}" rx="${h / 2}" `
        + `fill="${INK}"/>`);
    }
  }
  if (it.over && pieces[1]) { // a gray marker above the part beyond the plan; the names are drawn over it
    const pill = overPill(it.over, pieces[1], pad, w);
    out.shapes.push(`<rect x="${num(pill.x)}" y="${p.h - 18.5}" width="${num(pill.w)}" height="11" rx="3" `
      + 'fill="#C8C8C8"/>');
    out.text(num(pill.x + pill.w / 2), p.h - 10, it.over, { size: 9, fill: INK, anchor: 'middle' });
  }
}

function statusBadge(pr: Progress, out: PartsOut): void {
  const status = pr.needsEstimate ? EST : pr.status;
  out.shapes.push(...statusShapes(status));
  if (status === EST) {
    out.text(BADGE, BADGE + 2.8, '?', { size: 7.5, fill: INK, anchor: 'middle' });
  }
}

function collapsedPill(p: Placed, out: PartsOut): void { // a collapsed node shows how many nodes it hides
  const label = `+${p.hidden}`;
  const w = collapsedWidth(label);
  out.shapes.push(`<rect x="${num(p.w / 2 - w / 2)}" y="${p.h + 1}" width="${w}" height="${CHEVRON_HEIGHT}" rx="7" `
    + `fill="#fff" stroke="${EDGE}" stroke-width="1.25"/>`);
  out.text(num(p.w / 2), p.h + 12, label, { size: 11, fill: INK, anchor: 'middle' });
}

// the code, the effort line, the incomplete mark and the name lines
function nodeTexts(it: PrintNode, pad: number, out: PartsOut): void {
  const { p } = it;
  out.text(pad, 19, it.code, { size: 11.5, fill: MUTED });
  if (it.total) {
    out.text(p.w - ELEMENT_PAD, 19, it.total, { size: 11.5, fill: it.isAct ? INK : MUTED, anchor: 'end' });
  }
  if (it.incomplete) {
    const cx = p.w - ELEMENT_PAD - it.total.length * SMALL_CHAR - 10;
    out.shapes.push(`<circle cx="${num(cx)}" cy="14" r="6" fill="none" stroke="${INK}" stroke-width="1.25"/>`);
    out.text(num(cx), 17.5, '!', { size: 10, fill: INK, anchor: 'middle' });
  }
  const done = !!it.progress && it.isAct && it.progress.status === DONE; // muted, never struck through
  it.lines.forEach((line, i) => {
    out.text(pad, 8 + HEADER_HEIGHT + 2 + i * LINE_HEIGHT + 13, line, { size: 13, fill: done ? MUTED : INK });
  });
}

// a node as shapes (SVG source) and texts ({ x, y, size, fill, str, anchor } in chart pixels).
// svg2pdf is slow per <text>, so the PDF draws the texts itself from this list; tileSvg can still
// include them (texts: true) so the SVG alone stays a complete picture.
function nodeParts(it: PrintNode): { shapes: string; texts: PrintText[] } {
  if (it.parts) {
    return it.parts;
  }
  const { p } = it;
  const pad = it.isAct ? ACTIVITY_BAR + ELEMENT_PAD : ELEMENT_PAD;
  const texts: PrintText[] = [];
  const out: PartsOut = {
    shapes: [`<g transform="translate(${num(p.x)} ${num(p.y)})">`, ...boxShapes(it)],
    text: (x, y, str, { size, fill, anchor = 'start' }) => {
      texts.push({ x: p.x + x, y: p.y + y, size, fill, str, anchor });
    },
  };
  nodeTexts(it, pad, out);
  if (it.progress && !it.progress.empty) {
    progressBarShapes(it, it.progress, pad, out);
  }
  if (it.progress) {
    statusBadge(it.progress, out);
  }
  if (p.hidden) {
    collapsedPill(p, out);
  }
  out.shapes.push('</g>');
  it.parts = { shapes: out.shapes.join(''), texts };
  return it.parts;
}

// the status badge inside the top-left corner of a box (a badge on the corner itself would be cut off at the edge of
// the chart); centred at (5.5, 5.5), clear of the code and the effort line. The "?" text is added by the caller.
const BADGE = 5.5;
function statusShapes(status: Status): string[] {
  if (status === TODO) {
    return [];
  }
  const at = `<g transform="translate(${BADGE} ${BADGE})">`;
  const ring = (fill: string) => `<circle r="4.5" fill="${fill}" stroke="${INK}" stroke-width="1.25"/>`;
  if (status === WIP) {
    return [at, ring('#fff'), `<path d="M0 -2.8 A2.8 2.8 0 0 1 0 2.8 Z" fill="${INK}"/>`, '</g>'];
  }
  if (status === DONE) {
    return [at, ring(INK), '<path d="M-2.3 0.3 L-0.7 2 L2.3 -1.6" fill="none" stroke="#fff" stroke-width="1.4" '
      + 'stroke-linecap="round" stroke-linejoin="round"/>', '</g>'];
  }
  return [at, ring('#fff'), '</g>'];
}

const textSvg = (t: PrintText): string => {
  const anchor = t.anchor === 'start' ? '' : ` text-anchor="${t.anchor}"`;
  return `<text x="${num(t.x)}" y="${num(t.y)}" font-family="${FONT}" font-size="${t.size}" fill="${t.fill}"${anchor}>`
    + `${esc(t.str)}</text>`;
};

const hits = (rect: Rect, b: Rect, slack = 14): boolean =>
  b.x < rect.x + rect.w + slack && b.x + b.w > rect.x - slack && b.y < rect.y + rect.h + slack
  && b.y + b.h > rect.y - slack;

// SVG source for one sheet: only what touches the tile, viewBox = the tile's part of the chart
export function tileSvg(model: PrintModel, rect: Rect, { texts = true }: { texts?: boolean } = {}): string {
  const body: string[] = [];
  for (const e of model.edges) {
    const xs = e.points.map((q) => q[0]);
    const ys = e.points.map((q) => q[1]);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    if (hits(rect, { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }, 2)) {
      const points = e.points.map((q) => q.map(num).join(',')).join(' ');
      body.push(`<polyline points="${points}" fill="none" stroke="${EDGE}" stroke-width="1.25"/>`);
    }
  }
  for (const it of model.nodes) {
    if (!hits(rect, it.p)) {
      continue;
    }
    const parts = nodeParts(it);
    body.push(parts.shapes);
    if (texts) {
      body.push(...parts.texts.map(textSvg));
    }
  }
  const view = `${num(rect.x)} ${num(rect.y)} ${num(rect.w)} ${num(rect.h)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${num(rect.w)}" height="${num(rect.h)}" viewBox="${view}">`
    + `${body.join('')}</svg>`;
}

// the texts that touch the tile, in chart pixels
export function tileTexts(model: PrintModel, rect: Rect): PrintText[] {
  const out: PrintText[] = [];
  for (const it of model.nodes) {
    if (hits(rect, it.p)) {
      out.push(...nodeParts(it).texts);
    }
  }
  return out;
}
