// Reads the risk register of a file: untrusted, so each risk is checked against the tree that was just read. Throws
// FileError with a readable message.
import { isRiskStatus, validRating } from '../../model/risks.js';
import { cleanName, type Risk, type Tree } from '../../model/tree.js';
import { OPEN } from '../../model/vocab.js';
import { fail } from './file-error.js';

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

const text = (v: unknown): string => (typeof v === 'string' ? cleanName(v) : '');

function riskId(raw: unknown, seen: Set<string>): string {
  if (!isRec(raw) || typeof raw['id'] !== 'string' || !raw['id']) {
    return fail('A risk has no id.');
  }
  if (seen.has(raw['id'])) {
    fail(`Duplicate risk id ${raw['id']}.`);
  }
  seen.add(raw['id']);
  return raw['id'];
}

function parseRisk(tree: Tree, raw: unknown, seen: Set<string>): Risk {
  const id = riskId(raw, seen);
  const r = raw as Rec;
  const { nodeId, probability, impact, status = OPEN } = r;
  if (typeof nodeId !== 'string' || !tree.nodes[nodeId]) {
    fail(`Risk ${id} belongs to a missing node.`);
  }
  if (!validRating(probability) || !validRating(impact)) {
    fail(`Risk ${id} has an invalid probability or impact.`);
  }
  if (!isRiskStatus(status)) {
    fail(`Risk ${id} has an unknown status.`);
  }
  const title = text(r['title']);
  if (!title) {
    fail(`Risk ${id} has no title.`);
  }
  return { id, nodeId, title, probability, impact, status, response: text(r['response']), owner: text(r['owner']) };
}

// the register of a file: a missing list is an empty one
export function parseRisks(tree: Tree, raw: unknown): Risk[] {
  if (raw === undefined) {
    return [];
  }
  if (!Array.isArray(raw)) {
    return fail('The risks of the file are not a list.');
  }
  const seen = new Set<string>();
  return (raw as unknown[]).map((r) => parseRisk(tree, r, seen));
}
