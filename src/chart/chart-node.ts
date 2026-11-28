// What decides how a node looks (its facts, its change signature, its ARIA tree attributes) and small SVG helpers.
// node-drawer.ts draws it; chart.ts owns the state and the events.
import type { Progress } from '../model/calc/progress.js';
import type { Roll } from '../model/calc/rollup.js';
import { element, parentOf, type Kind, type Unit, type Tree, type WbsNode } from '../model/tree.js';
import type { LayoutResult, Placed } from '../layout/layout.js';
import type { DropTarget } from './drop.js';
import { fmtEffort, fmtElementTotal, fmtTotal } from '../present/format.js';
import { progressDescription, progressUnit } from '../present/progress-format.js';
import { ACT, ELEM, PP } from '../model/vocab.js';

const NS = 'http://www.w3.org/2000/svg';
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
  const hasElems = n.type === ELEM && n.children.some((c) => tree.nodes[c]?.type === ELEM);
  const hasActs = n.type === ELEM && n.children.length > 0 && !hasElems;
  const { displayUnit: unit, hoursPerDay } = tree.settings;
  return { code, hours: roll.hours, incomplete: roll.incomplete, rough: roll.rough, unit, hoursPerDay,
    chevron: hasElems || (hasActs && showActivities), progress };
}

export const unitFor = (n: WbsNode, info: NodeInfo): Unit => progressUnit(n, info.unit);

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
  return JSON.stringify([p.x, p.y, p.w, p.h, p.kind, p.hidden, n.name, n.type === ELEM && n.collapsed,
    info, n.type === ACT ? n.effort : 0, selected, dim, aria]);
}

// the effort text a screen reader hears: progress figures, or the planned effort
function ariaTotal(p: Placed, n: WbsNode, info: NodeInfo): string {
  if (info.progress) {
    return progressDescription(info.progress, unitFor(n, info), info.hoursPerDay);
  }
  if (p.kind === ACT) {
    return fmtEffort(n.type === ACT ? n.effort : null);
  }
  return fmtElementTotal(p.kind, info, info.unit, info.hoursPerDay)
    || fmtTotal(info.hours, info.unit, info.hoursPerDay);
}

function ariaLabel(p: Placed, n: WbsNode, info: NodeInfo): string {
  const total = ariaTotal(p, n, info);
  const roughKind = p.kind === PP ? ' (rough estimate)' : ' (includes rough estimates)';
  const roughNote = info.rough ? roughKind : '';
  const shownTotal = total ? `, ${total.replace(/^(~|rough )/, '')}${roughNote}` : '';
  return `${info.code} ${n.name}, ${KIND_LABEL[p.kind]}${shownTotal}`;
}

// ARIA tree position of a node: flat treeitems with level / position / set size
export function ariaFor(tree: Tree, result: LayoutResult, { p, n, info }: Drawable): Record<string, string | number> {
  const parent = parentOf(tree, p.id);
  const siblings = parent ? element(tree, parent).children : [p.id];
  const level = p.kind === ACT ? result.nodes.get(parent!)!.level! + 1 : p.level!;
  const expanded: Record<string, string> = info.chevron
    ? { 'aria-expanded': String(!(n.type === ELEM && n.collapsed)) }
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
