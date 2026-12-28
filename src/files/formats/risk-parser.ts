// Reads the risk register of a file: untrusted, so each risk is checked against the tree that was just read. Throws
// FileError with a readable message.
import { isRiskStatus, validRating } from '../../model/risks.js';
import { cleanName, type Risk, type Tree } from '../../model/tree.js';
import { OPEN } from '../../model/vocab.js';
import { fail } from './file-error.js';
import { msg } from '../../i18n/index.js';

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

const text = (v: unknown): string => (typeof v === 'string' ? cleanName(v) : '');

function riskId(raw: unknown, seen: Set<string>): string {
  if (!isRec(raw) || typeof raw['id'] !== 'string' || !raw['id']) {
    return fail(msg.file.riskNoId);
  }
  if (seen.has(raw['id'])) {
    fail(msg.file.duplicateRisk(String(raw['id'])));
  }
  seen.add(raw['id']);
  return raw['id'];
}

// the id of a team member of the file, or '' when the risk has no owner
function ownerOf(tree: Tree, riskId: string, raw: unknown): string {
  if (raw === undefined || raw === null || raw === '') {
    return '';
  }
  if (typeof raw !== 'string' || !tree.team.some((m) => m.id === raw)) {
    return fail(msg.file.riskOwner(riskId));
  }
  return raw;
}

function parseRisk(tree: Tree, raw: unknown, seen: Set<string>): Risk {
  const id = riskId(raw, seen);
  const r = raw as Rec;
  const { nodeId, probability, impact, status = OPEN } = r;
  if (typeof nodeId !== 'string' || !tree.nodes[nodeId]) {
    fail(msg.file.riskNode(id));
  }
  if (!validRating(probability) || !validRating(impact)) {
    fail(msg.file.riskRating(id));
  }
  if (!isRiskStatus(status)) {
    fail(msg.file.riskStatus(id));
  }
  const title = text(r['title']);
  if (!title) {
    fail(msg.file.riskNoTitle(id));
  }
  return { id, nodeId, title, probability, impact, status, response: text(r['response']),
    owner: ownerOf(tree, id, r['owner']) };
}

// the register of a file: a missing list is an empty one
export function parseRisks(tree: Tree, raw: unknown): Risk[] {
  if (raw === undefined) {
    return [];
  }
  if (!Array.isArray(raw)) {
    return fail(msg.file.risksNotList);
  }
  const seen = new Set<string>();
  return (raw as unknown[]).map((r) => parseRisk(tree, r, seen));
}
