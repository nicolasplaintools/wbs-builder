// The project team: the checks on a member's fields and how a member is used. A member is named by nodes (as
// responsible) and by risks (as owner); the team is the tree's `team` list.
import { ModelError, cleanName, type Member, type Tree } from './tree.js';
import { msg } from '../i18n/index.js';

export interface MemberFields { name?: string; role?: string }

export function newMemberId(tree: Tree): string {
  const radix = 36;
  let n = tree.team.length;
  let id: string;
  do {
    id = `m_${(++n).toString(radix)}`;
  }
  while (tree.team.some((m) => m.id === id));
  return id;
}

export function member(tree: Tree, id: string): Member {
  const m = tree.team.find((x) => x.id === id);
  if (!m) {
    throw new ModelError(`Unknown team member ${id}.`);
  }
  return m;
}

// the id of a member that is there; throws ModelError
export function requireMember(tree: Tree, id: string): string {
  return member(tree, id).id;
}

// the fields given, cleaned like a name (one line, cut); a given name must not be empty
export function checkedMember(f: MemberFields): MemberFields {
  const out: MemberFields = {};
  if (f.name !== undefined) {
    out.name = cleanName(f.name);
    if (!out.name) {
      throw new ModelError(msg.edit.memberName);
    }
  }
  if (f.role !== undefined) {
    out.role = cleanName(f.role);
  }
  return out;
}

// how many nodes name the member as responsible and how many risks as owner
export function memberUsage(tree: Tree, id: string): { nodes: number; risks: number } {
  const nodes = Object.values(tree.nodes).filter((n) => n?.responsible === id).length;
  return { nodes, risks: tree.risks.filter((r) => r.owner === id).length };
}
