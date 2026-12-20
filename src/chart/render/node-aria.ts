// The ARIA tree attributes of a node: what a screen reader hears about it and where it sits in the tree.
import { element, parentOf, type Kind, type Tree } from '../../model/tree.js';
import type { LayoutResult } from '../../layout/layout.js';
import { progressDescription } from '../../present/progress-format.js';
import { riskLevel } from '../../model/risks.js';
import { ACT, ELEM, PP } from '../../model/vocab.js';
import { unitFor, visibleTotal, type Drawable } from './node-info.js';

const KIND_LABEL: Record<Kind, string> = {
  project: 'project',
  summary: 'summary package',
  workPackage: 'work package',
  planningPackage: 'planning package',
  activity: 'activity',
};

// What a screen reader hears. It starts with the text drawn on the node, in the order it is drawn (code, name, effort),
// so that a person who says what they see (voice control) names the node correctly; what the picture shows only by
// shape or colour follows: the kind, the progress in words, rough estimates, the responsible and the risk.
function ariaLabel(d: Drawable): string {
  const { p, n, info } = d;
  const drawn = visibleTotal(d);
  const head = [`${info.code} ${n.name}`, drawn].filter(Boolean).join(' ');
  const roughKind = p.kind === PP ? 'rough estimate' : 'includes rough estimates';
  const parts = [KIND_LABEL[p.kind]];
  if (info.incomplete && p.kind !== ACT && !info.progress) {
    parts.push('effort missing below');
  }
  if (info.progress) {
    parts.push(progressDescription(info.progress, unitFor(n, info), info.hoursPerDay));
  }
  if (info.rough) {
    parts.push(roughKind);
  }
  if (info.responsible) {
    parts.push(`responsible ${info.responsible.name}`);
  }
  if (info.risk !== undefined) {
    parts.push(`risk exposure ${info.risk} (${riskLevel(info.risk)})`);
  }
  return `${head}, ${parts.join(', ')}`;
}

// ARIA tree position of a node: flat treeitems with level / position / set size
export function ariaFor(tree: Tree, result: LayoutResult, d: Drawable): Record<string, string | number> {
  const { p, n, info } = d;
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
    'aria-label': ariaLabel(d),
    ...expanded,
  };
}
