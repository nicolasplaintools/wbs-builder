// What decides how a node looks: its facts and its change signature.
// node-drawer.ts draws it; chart.ts owns the state and the events.
import type { Progress } from '../../model/calc/progress.js';
import type { Roll } from '../../model/calc/rollup.js';
import type { Unit, Tree, WbsNode } from '../../model/tree.js';
import { ACTIVITY_BAR, ELEMENT_PAD, type Placed } from '../../layout/layout.js';
import { fmtEffort, fmtElementTotal } from '../../present/format.js';
import { effortLine, progressUnit } from '../../present/progress-format.js';
import { ACT, ELEM } from '../../model/vocab.js';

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
  risk?: number | undefined; // the highest open risk score of the node and what is below it; none: no open risk
  responsible?: { name: string; role: string } | undefined; // the team member the node is assigned to
}

// what the sheet around a node adds to the node itself
export interface InfoInput {
  code: string;
  roll: Roll;
  progress: Progress | undefined;
  risk: number | undefined;
  showActivities: boolean;
}

export function nodeInfo(tree: Tree, n: WbsNode, { code, roll, progress, risk, showActivities }: InfoInput): NodeInfo {
  const hasElems = n.type === ELEM && n.children.some((c) => tree.nodes[c]?.type === ELEM);
  const hasActs = n.type === ELEM && n.children.length > 0 && !hasElems;
  const { displayUnit: unit, hoursPerDay } = tree.settings;
  const who = n.responsible ? tree.team.find((m) => m.id === n.responsible) : undefined;
  return { code, hours: roll.hours, incomplete: roll.incomplete, rough: roll.rough, unit, hoursPerDay,
    chevron: hasElems || (hasActs && showActivities), progress, risk,
    responsible: who && { name: who.name, role: who.role } };
}

export const unitFor = (n: WbsNode, info: NodeInfo): Unit => progressUnit(n, info.unit);

export const SMALL_CHAR = 6.4; // approx. glyph width of 11.5 px tabular figures, to place the "incomplete" mark

// the effort text in the header: the Progress view takes the longest line that fits beside the code; a planning
// package has no activities yet, so in the Plan view it shows only its rough estimate, if it has one
export function visibleTotal({ p, n, info }: Drawable): string {
  const pr = info.progress;
  if (pr) {
    const pad = p.kind === ACT ? ACTIVITY_BAR + ELEMENT_PAD : ELEMENT_PAD;
    return effortLine(pr, unitFor(n, info), info.hoursPerDay, p.w - pad - ELEMENT_PAD
      - (info.code.length + 1) * SMALL_CHAR);
  }
  if (p.kind === ACT) {
    return fmtEffort(n.type === ACT ? n.effort : null);
  }
  return fmtElementTotal(p.kind, info, info.unit, info.hoursPerDay);
}

// everything that decides how a node looks: equal signatures mean the drawn node can stay as it is
export function nodeSignature({ p, n, info }: Drawable, state: NodeState): string {
  const { aria, selected, dim } = state;
  return JSON.stringify([p.x, p.y, p.w, p.h, p.kind, p.hidden, n.name, n.type === ELEM && n.collapsed,
    info, n.type === ACT ? n.effort : 0, selected, dim, aria]);
}
