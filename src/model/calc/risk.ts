// The risk exposure of each node: the highest score among the open risks of the node and of everything below it.
// Nodes with no open risk are not in the result.
import { riskScore } from '../risks.js';
import { parentOf, type Tree } from '../tree.js';
import { OPEN } from '../vocab.js';

export function exposure(tree: Tree): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of tree.risks) {
    if (r.status !== OPEN) {
      continue;
    }
    const score = riskScore(r);
    for (let id: string | null = r.nodeId; id !== null; id = parentOf(tree, id)) {
      out.set(id, Math.max(out.get(id) ?? 0, score));
    }
  }
  return out;
}
