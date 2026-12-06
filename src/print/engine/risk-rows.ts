// The risks a print lists: those of the printed nodes, open ones first and the highest score first, with the node
// they belong to named by its code. Pure data; the PDF decides how it looks.
import { codes } from '../../model/numbering.js';
import { riskLevel, riskScore, type RiskLevel } from '../../model/risks.js';
import { subtreeIds, type RiskStatus, type Tree } from '../../model/tree.js';
import { CLOSED, MITIGATED, OPEN } from '../../model/vocab.js';

export interface PrintRisk {
  score: number;
  level: RiskLevel;
  probability: number;
  impact: number;
  title: string;
  node: string; // "1.2.1 Visual design"
  status: RiskStatus;
  owner: string;
  response: string;
}

const STATUS_ORDER: Record<RiskStatus, number> = { [OPEN]: 0, [MITIGATED]: 1, [CLOSED]: 2 };

export function riskRows(tree: Tree, rootId: string): PrintRisk[] {
  const printed = new Set(subtreeIds(tree, rootId));
  const code = codes(tree);
  return tree.risks.filter((r) => printed.has(r.nodeId))
    .map((r) => ({ score: riskScore(r), level: riskLevel(riskScore(r)), probability: r.probability, impact: r.impact,
      title: r.title, node: `${code.get(r.nodeId) ?? ''} ${tree.nodes[r.nodeId]?.name ?? ''}`.trim(), status: r.status,
      owner: tree.team.find((m) => m.id === r.owner)?.name ?? '', response: r.response }))
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.score - a.score); // stable: register order
}
