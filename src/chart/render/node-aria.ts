// The ARIA tree attributes of a node: what a screen reader hears about it and where it sits in the tree.
import { element, parentOf, type Kind, type Tree, type WbsNode } from '../../model/tree.js';
import type { LayoutResult, Placed } from '../../layout/layout.js';
import { fmtEffort, fmtElementTotal, fmtTotal } from '../../present/format.js';
import { progressDescription } from '../../present/progress-format.js';
import { riskLevel } from '../../model/risks.js';
import { ACT, ELEM, PP } from '../../model/vocab.js';
import { unitFor, type Drawable, type NodeInfo } from './node-info.js';

const KIND_LABEL: Record<Kind, string> = {
  project: 'project',
  summary: 'summary package',
  workPackage: 'work package',
  planningPackage: 'planning package',
  activity: 'activity',
};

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
  const risk = info.risk === undefined ? '' : `, risk exposure ${info.risk} (${riskLevel(info.risk)})`;
  const who = info.responsible ? `, responsible ${info.responsible.name}` : '';
  return `${info.code} ${n.name}, ${KIND_LABEL[p.kind]}${shownTotal}${who}${risk}`;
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
