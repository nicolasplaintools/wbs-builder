// The printable chart: the same layout as on screen, drawn black on white with explicit attributes
// (svg2pdf does not resolve CSS variables), cut into one small SVG per sheet.
import { codes } from '../../../model/numbering.js';
import { progressOf, type Progress } from '../../../model/calc/progress.js';
import { rollup } from '../../../model/calc/rollup.js';
import { node, type Tree, type View, type WbsNode } from '../../../model/tree.js';
import { ACTIVITY_BAR, ACTIVITY_INSET, CHEVRON_HEIGHT, ELEMENT_PAD, layout, type Placed }
  from '../../../layout/layout.js';
import { wrapText } from '../../../present/text.js';
import { fmtEffort, fmtElementTotal } from '../../../present/format.js';
import { effortLine, overrunToken, progressUnit } from '../../../present/progress-format.js';
import { ACT, PLAN, PROG } from '../../../model/vocab.js';
import { NodeParts } from './node-parts.js';
import { EDGE, FONT, SMALL_CHAR, esc, num } from './print-style.js';
import type { ContentKind, ContentMode, PrintModel, PrintNode, PrintText, Rect } from './print-types.js';
import { EFF, FULL, NAMES } from '../words.js';

const MAX_LINES = 3;

export { FONT } from './print-style.js';
export type { ContentKind, ContentMode, PrintModel, PrintNode, PrintText, Rect } from './print-types.js';

export const CONTENT: Record<ContentKind, ContentMode> = {
  [FULL]: { label: 'WBS with activities and effort', activities: true, totals: true },
  [EFF]: { label: 'WBS with effort, no activities', activities: false, totals: true },
  [NAMES]: { label: 'Names and codes only', activities: false, totals: false },
};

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

// a node as shapes and texts, made once
function nodeParts(it: PrintNode): { shapes: string; texts: PrintText[] } {
  it.parts ??= new NodeParts(it).build();
  return it.parts;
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
