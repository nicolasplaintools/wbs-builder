// How one node looks: its SVG shapes and its ARIA tree attributes. chart.ts owns the state and the events.
import type { Progress, Status } from '../model/progress.js';
import type { Roll } from '../model/rollup.js';
import { element, parentOf, type Kind, type Unit, type Tree, type WbsNode } from '../model/tree.js';
import {
  ACTIVITY_BAR, ACTIVITY_INSET, CHEVRON_HEIGHT, ELEMENT_PAD, HEADER_HEIGHT, type LayoutResult, type Placed,
} from '../layout/layout.js';
import { wrapText } from '../layout/text.js';
import type { DropTarget } from './drop.js';
import { fmtEffort, fmtElementTotal, fmtTotal } from './format.js';
import {
  barPieces, barRow, collapsedWidth, effortLine, overPill, overrunToken, progressDescription, progressUnit,
} from './progress-format.js';

const NS = 'http://www.w3.org/2000/svg';
const LINE_HEIGHT = 17;
const MAX_LINES = 3;
const SMALL_CHAR = 6.4; // approx. glyph width of 11.5 px tabular figures, to place the "incomplete" mark
const KIND_LABEL: Record<Kind, string> = {
  project: 'project',
  summary: 'summary package',
  workPackage: 'work package',
  planningPackage: 'planning package',
  activity: 'activity',
};

// a placed node with its model node and display facts
export interface Drawable { p: Placed; n: WbsNode; info: NodeInfo }
export interface NodeState { aria: Record<string, string | number>; selected: boolean; dim: boolean }

export interface NodeInfo {
  code: string;
  hours: number;
  incomplete: boolean;
  rough: boolean;
  unit: Unit;
  hoursPerDay: number;
  chevron: boolean;
  progress?: Progress | undefined; // set in the Progress view
}

// what the sheet around a node adds to the node itself
export interface InfoInput { code: string; roll: Roll; progress: Progress | undefined; showActivities: boolean }

export function nodeInfo(tree: Tree, n: WbsNode, { code, roll, progress, showActivities }: InfoInput): NodeInfo {
  const hasElems = n.type === 'element' && n.children.some((c) => tree.nodes[c]?.type === 'element');
  const hasActs = n.type === 'element' && n.children.length > 0 && !hasElems;
  const { displayUnit: unit, hoursPerDay } = tree.settings;
  return { code, hours: roll.hours, incomplete: roll.incomplete, rough: roll.rough, unit, hoursPerDay,
    chevron: hasElems || (hasActs && showActivities), progress };
}

const unitFor = (n: WbsNode, info: NodeInfo): Unit => progressUnit(n, info.unit);

// status mark: a badge on the top-left corner of the box
function statusMark(status: Status, description: string): SVGGElement | null {
  if (status === 'notStarted') {
    return null;
  }
  const g = el('g', { class: `status-mark ${status}`, transform: 'translate(0 0)' });
  g.append(el('title', {}, description), el('circle', { r: 7 }));
  if (status === 'inProgress') {
    g.append(el('path', { class: 'fill', d: 'M0 -4.5 A4.5 4.5 0 0 1 0 4.5 Z' }));
  }
  else if (status === 'done') {
    g.append(el('path', { class: 'tick', d: 'M-3.5 0.5 L-1 3 L3.5 -2.5' }));
  }
  else {
    g.append(el('text', { y: 3.5, 'text-anchor': 'middle' }, '?'));
  }
  return g;
}

export function el<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, string | number> = {},
  text?: string,
): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) {
    e.setAttribute(k, String(v));
  }
  if (text !== undefined) {
    e.textContent = text;
  }
  return e;
}

// canvas-based width of a string in the node label font
export function createMeasurer(font = '13px "IBM Plex Sans Condensed", sans-serif'): (s: string) => number {
  const ctx = document.createElement('canvas').getContext('2d')!;
  return (str: string) => {
    ctx.font = font; // set each time so a font that finishes loading later is picked up
    return ctx.measureText(str).width;
  };
}

// everything that decides how a node looks: equal signatures mean the drawn node can stay as it is
export function nodeSignature({ p, n, info }: Drawable, state: NodeState): string {
  const { aria, selected, dim } = state;
  return JSON.stringify([p.x, p.y, p.w, p.h, p.kind, p.hidden, n.name, n.type === 'element' && n.collapsed,
    info, n.type === 'activity' ? n.effort : 0, selected, dim, aria]);
}

interface NodeCtx { g: SVGGElement; p: Placed; n: WbsNode; info: NodeInfo; pad: number; unit: Unit }

// the effort text in the header: the Progress view takes the longest line that fits beside the code; a planning package
// has no activities yet, so in the Plan view it shows only its rough estimate, if it has one
function totalTextFor({ p, n, info, pad, unit }: NodeCtx): string {
  const pr = info.progress;
  if (pr) {
    return effortLine(pr, unit, info.hoursPerDay, p.w - pad - ELEMENT_PAD - (info.code.length + 1) * SMALL_CHAR);
  }
  if (p.kind === 'activity') {
    return fmtEffort(n.type === 'activity' ? n.effort : null);
  }
  return fmtElementTotal(p.kind, info, info.unit, info.hoursPerDay);
}

// a thin bar along the bottom edge: the plan, the part beyond it, and the share complete
function appendProgressBar({ g, p, pad, unit, info }: NodeCtx, pr: Progress): void {
  const w = p.w - pad - ELEMENT_PAD;
  const pieces = barPieces(pr, w);
  for (const q of pieces) {
    const [y, h] = barRow(q, pieces.length, p.h);
    const beyond = !q.thin && pieces.length > 1; // the part beyond the plan has a yellow track
    g.append(el('rect', { class: beyond ? 'p-track over' : 'p-track', x: pad + q.x, y, width: q.w, height: h,
      rx: h / 2 }),
    el('rect', { class: 'p-fill', x: pad + q.x, y, width: q.fill, height: h, rx: h / 2 }));
  }
  const over = overrunToken(pr, unit, info.hoursPerDay);
  if (over && pieces[1]) { // a yellow marker just above the part beyond the plan, behind the name
    const pill = overPill(over, pieces[1], pad, w);
    g.append(el('rect', { class: 'over-pill', x: pill.x, y: p.h - 18.5, width: pill.w, height: 11, rx: 3 }),
      el('text', { class: 'over-text', x: pill.x + pill.w / 2, y: p.h - 10, 'text-anchor': 'middle' }, over));
  }
}

function appendIncompleteMark(g: SVGGElement, p: Placed, totalText: string): void {
  const cx = p.w - ELEMENT_PAD - totalText.length * SMALL_CHAR - 10;
  const mark = el('g', { class: 'incomplete', transform: `translate(${cx} ${8 + 6})` });
  const why = 'Effort is missing below: activities without an estimate (counted as 0) or packages without activities';
  mark.append(el('title', {}, why), el('circle', { r: 6 }), el('text', { y: 3.5, 'text-anchor': 'middle' }, '!'));
  g.append(mark);
}

function appendChevron(g: SVGGElement, p: Placed, n: WbsNode): void {
  const collapsed = n.type === 'element' && n.collapsed;
  const label = collapsed ? `+${p.hidden}` : '−';
  const w = collapsed ? collapsedWidth(label) : CHEVRON_HEIGHT;
  const chev = el('g', {
    class: 'chev',
    'data-chevron': p.id,
    transform: `translate(${p.w / 2} ${p.h + 1 + CHEVRON_HEIGHT / 2})`, // outside the box, below its bottom edge
    role: 'button',
    'aria-label': collapsed ? 'Expand' : 'Collapse',
  });
  chev.append(
    el('rect', { x: -w / 2, y: -CHEVRON_HEIGHT / 2, width: w, height: CHEVRON_HEIGHT, rx: CHEVRON_HEIGHT / 2 }),
    el('text', { y: 4, 'text-anchor': 'middle' }, label),
  );
  g.append(chev);
}

function appendFrame({ g, p, info, pad }: NodeCtx): void {
  const isAct = p.kind === 'activity';
  g.append(el('rect', { class: 'n-rect', width: p.w, height: p.h, rx: isAct ? 4 : 6 }));
  if (isAct) {
    g.append(el('rect', { class: 'n-bar', width: ACTIVITY_BAR, height: p.h, rx: 1 }));
  }
  g.append(el('text', { class: 'code', x: pad, y: 8 + 11 }, info.code));
}

// the effort text in the header, with the progress figures as its tooltip; returns the text
function appendTotal(c: NodeCtx): string {
  const { g, p, info } = c;
  const text = totalTextFor(c);
  const total = el('text', { class: 'total', x: p.w - ELEMENT_PAD, y: 8 + 11, 'text-anchor': 'end' }, text);
  if (info.progress) {
    total.append(el('title', {}, progressDescription(info.progress, c.unit, info.hoursPerDay)));
  }
  g.append(total);
  return text;
}

function appendStatusBadge({ g, info, unit }: NodeCtx): void {
  const pr = info.progress;
  const badge = pr && statusMark(pr.needsEstimate ? 'needsEstimate' : pr.status,
    progressDescription(pr, unit, info.hoursPerDay));
  if (badge) {
    g.append(badge);
  }
}

function appendNameLines({ g, p, n, pad }: NodeCtx, measureText: ((s: string) => number) | undefined): void {
  const textW = p.w - (p.kind === 'activity' ? ACTIVITY_INSET : 2 * ELEMENT_PAD);
  const lines = wrapText(n.name, textW, measureText ?? ((s) => s.length * 6), MAX_LINES);
  lines.forEach((line, i) => {
    g.append(el('text', { class: 'name', x: pad, y: 8 + HEADER_HEIGHT + 2 + i * LINE_HEIGHT + 13 }, line));
  });
}

function nodeCtx(g: SVGGElement, p: Placed, n: WbsNode, info: NodeInfo): NodeCtx {
  const pad = p.kind === 'activity' ? ACTIVITY_BAR + ELEMENT_PAD : ELEMENT_PAD;
  return { g, p, n, info, pad, unit: unitFor(n, info) };
}

export function drawNode(g: SVGGElement, d: Drawable, measureText: ((s: string) => number) | undefined): void {
  const { p, n, info } = d;
  g.replaceChildren();
  const ctx = nodeCtx(g, p, n, info);
  const pr = info.progress;
  appendFrame(ctx);
  const totalText = appendTotal(ctx);
  g.classList.toggle('done', !!pr && p.kind === 'activity' && pr.status === 'done');
  if (pr && !pr.empty) {
    appendProgressBar(ctx, pr);
  }
  appendStatusBadge(ctx);
  if (info.incomplete && p.kind !== 'activity' && !pr) {
    appendIncompleteMark(g, p, totalText);
  }
  appendNameLines(ctx, measureText);
  if (info.chevron) {
    appendChevron(g, p, n);
  }
}

// the effort text a screen reader hears: progress figures, or the planned effort
function ariaTotal(p: Placed, n: WbsNode, info: NodeInfo): string {
  if (info.progress) {
    return progressDescription(info.progress, unitFor(n, info), info.hoursPerDay);
  }
  if (p.kind === 'activity') {
    return fmtEffort(n.type === 'activity' ? n.effort : null);
  }
  return fmtElementTotal(p.kind, info, info.unit, info.hoursPerDay)
    || fmtTotal(info.hours, info.unit, info.hoursPerDay);
}

function ariaLabel(p: Placed, n: WbsNode, info: NodeInfo): string {
  const total = ariaTotal(p, n, info);
  const roughKind = p.kind === 'planningPackage' ? ' (rough estimate)' : ' (includes rough estimates)';
  const roughNote = info.rough ? roughKind : '';
  const shownTotal = total ? `, ${total.replace(/^(~|rough )/, '')}${roughNote}` : '';
  return `${info.code} ${n.name}, ${KIND_LABEL[p.kind]}${shownTotal}`;
}

// ARIA tree position of a node: flat treeitems with level / position / set size
export function ariaFor(tree: Tree, result: LayoutResult, { p, n, info }: Drawable): Record<string, string | number> {
  const parent = parentOf(tree, p.id);
  const siblings = parent ? element(tree, parent).children : [p.id];
  const level = p.kind === 'activity' ? result.nodes.get(parent!)!.level! + 1 : p.level!;
  const expanded: Record<string, string> = info.chevron
    ? { 'aria-expanded': String(!(n.type === 'element' && n.collapsed)) }
    : {};
  return {
    'aria-level': level,
    'aria-posinset': siblings.indexOf(p.id) + 1,
    'aria-setsize': siblings.length,
    'aria-label': ariaLabel(p, n, info),
    ...expanded,
  };
}

export function div(cls: string): HTMLDivElement {
  const d = document.createElement('div');
  d.className = cls;
  d.hidden = true;
  return d;
}

// the drop indicator of a drag target: a box around the package, or a bar beside / above / below a node
export function indicatorShape(target: DropTarget): SVGRectElement {
  const i = target.indicator;
  const cls = `drop-ind ${target.ok ? 'ok' : 'bad'}`;
  if (i.type === 'box') {
    return el('rect', { class: cls, x: i.x - 3, y: i.y - 3, width: i.w + 6, height: i.h + 6, rx: 8 });
  }
  if (i.type === 'vbar') {
    return el('rect', { class: `${cls} bar`, x: i.x - 2, y: i.y, width: 4, height: i.h, rx: 2 });
  }
  return el('rect', { class: `${cls} bar`, x: i.x, y: i.y - 2, width: i.w, height: 4, rx: 2 });
}
