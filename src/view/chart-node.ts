// How one node looks: its SVG shapes and its ARIA tree attributes. chart.ts owns the state and the events.
import { element, parentOf, type Kind, type Unit, type Tree, type WbsNode } from '../model/tree.js';
import {
  ACTIVITY_BAR, ACTIVITY_INSET, ELEMENT_PAD, HEADER_HEIGHT, type LayoutResult, type Placed,
} from '../layout/layout.js';
import { wrapText } from '../layout/text.js';
import type { DropTarget } from './drop.js';
import { fmtEffort, fmtElementTotal, fmtTotal } from './format.js';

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

export interface NodeInfo {
  code: string;
  hours: number;
  incomplete: boolean;
  rough: boolean;
  unit: Unit;
  hoursPerDay: number;
  chevron: boolean;
}

export function el<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, string | number> = {},
  text?: string,
): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text !== undefined) e.textContent = text;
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

export function drawNode(
  g: SVGGElement,
  p: Placed,
  n: WbsNode,
  info: NodeInfo,
  measureText: ((s: string) => number) | undefined,
): void {
  g.replaceChildren();
  const isAct = p.kind === 'activity';
  const pad = isAct ? ACTIVITY_BAR + ELEMENT_PAD : ELEMENT_PAD;
  const textW = p.w - (isAct ? ACTIVITY_INSET : 2 * ELEMENT_PAD);
  const lines = wrapText(n.name, textW, measureText ?? ((s) => s.length * 6), MAX_LINES);

  g.append(el('rect', { class: 'n-rect', width: p.w, height: p.h, rx: isAct ? 4 : 6 }));
  if (isAct) g.append(el('rect', { class: 'n-bar', width: ACTIVITY_BAR, height: p.h, rx: 1 }));
  g.append(el('text', { class: 'code', x: pad, y: 8 + 11 }, info.code));

  // a planning package has no activities yet: it shows only its rough estimate, if it has one
  const totalText = isAct
    ? fmtEffort(n.type === 'activity' ? n.effort : null)
    : fmtElementTotal(p.kind, info, info.unit, info.hoursPerDay);
  g.append(el('text', { class: 'total', x: p.w - ELEMENT_PAD, y: 8 + 11, 'text-anchor': 'end' }, totalText));
  if (info.incomplete && !isAct) {
    const cx = p.w - ELEMENT_PAD - totalText.length * SMALL_CHAR - 10;
    const mark = el('g', { class: 'incomplete', transform: `translate(${cx} ${8 + 6})` });
    const why = 'Effort is missing below: activities without an estimate (counted as 0) or packages without activities';
    mark.append(el('title', {}, why), el('circle', { r: 6 }), el('text', { y: 3.5, 'text-anchor': 'middle' }, '!'));
    g.append(mark);
  }
  lines.forEach((line, i) => {
    g.append(el('text', { class: 'name', x: pad, y: 8 + HEADER_HEIGHT + 2 + i * LINE_HEIGHT + 13 }, line));
  });

  if (info.chevron) {
    const collapsed = n.type === 'element' && n.collapsed;
    const label = collapsed ? `+${p.hidden}` : '−';
    const w = collapsed ? Math.max(18, label.length * 7 + 10) : 16;
    const chev = el('g', {
      class: 'chev',
      'data-chevron': p.id,
      transform: `translate(${p.w / 2} ${p.h})`,
      role: 'button',
      'aria-label': collapsed ? 'Expand' : 'Collapse',
    });
    chev.append(
      el('rect', { x: -w / 2, y: -8, width: w, height: 16, rx: 8 }),
      el('text', { y: 4, 'text-anchor': 'middle' }, label),
    );
    g.append(chev);
  }
}

// ARIA tree position of a node: flat treeitems with level / position / set size
export function ariaFor(
  tree: Tree,
  result: LayoutResult,
  p: Placed,
  n: WbsNode,
  info: NodeInfo,
): Record<string, string | number> {
  const parent = parentOf(tree, p.id);
  const siblings = parent ? element(tree, parent).children : [p.id];
  const level = p.kind === 'activity' ? result.nodes.get(parent!)!.level! + 1 : p.level!;
  const total = p.kind === 'activity'
    ? fmtEffort(n.type === 'activity' ? n.effort : null)
    : fmtElementTotal(p.kind, info, info.unit, info.hoursPerDay) || fmtTotal(info.hours, info.unit, info.hoursPerDay);
  const roughKind = p.kind === 'planningPackage' ? ' (rough estimate)' : ' (includes rough estimates)';
  const roughNote = info.rough ? roughKind : '';
  const shownTotal = total ? `, ${total.replace(/^(~|rough )/, '')}${roughNote}` : '';
  const label = `${info.code} ${n.name}, ${KIND_LABEL[p.kind]}${shownTotal}`;
  const expanded: Record<string, string> = info.chevron
    ? { 'aria-expanded': String(!(n.type === 'element' && n.collapsed)) }
    : {};
  return {
    'aria-level': level,
    'aria-posinset': siblings.indexOf(p.id) + 1,
    'aria-setsize': siblings.length,
    'aria-label': label,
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
  if (i.type === 'vbar') return el('rect', { class: `${cls} bar`, x: i.x - 2, y: i.y, width: 4, height: i.h, rx: 2 });
  return el('rect', { class: `${cls} bar`, x: i.x, y: i.y - 2, width: i.w, height: 4, rx: 2 });
}
