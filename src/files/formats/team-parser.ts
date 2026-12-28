// Reads the team of a file: untrusted, so each member is checked. Throws FileError with a readable message.
import { cleanName, type Member } from '../../model/tree.js';
import { fail } from './file-error.js';
import { msg } from '../../i18n/index.js';

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

const text = (v: unknown): string => (typeof v === 'string' ? cleanName(v) : '');

function parseMember(raw: unknown, seen: Set<string>): Member {
  if (!isRec(raw) || typeof raw['id'] !== 'string' || !raw['id']) {
    return fail(msg.file.memberNoId);
  }
  const { id } = raw;
  if (seen.has(id)) {
    fail(msg.file.duplicateMember(id));
  }
  seen.add(id);
  const name = text(raw['name']);
  if (!name) {
    fail(msg.file.memberNoName(id));
  }
  return { id, name, role: text(raw['role']) };
}

// the team of a file: a missing list is an empty one
export function parseTeam(raw: unknown): Member[] {
  if (raw === undefined) {
    return [];
  }
  if (!Array.isArray(raw)) {
    return fail(msg.file.teamNotList);
  }
  const seen = new Set<string>();
  return (raw as unknown[]).map((m) => parseMember(m, seen));
}
