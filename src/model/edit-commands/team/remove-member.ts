import { member } from '../../team.js';
import type { Member, Risk, Tree, WbsNode } from '../../tree.js';
import type { Command } from '../command.js';

// a member who leaves the team stops being responsible and owner everywhere; undo puts it all back
export class RemoveMember implements Command {
  readonly label = 'Remove team member';
  private removed: { member: Member; index: number; nodes: WbsNode[]; risks: Risk[] } | undefined;

  constructor(private readonly target: string) {}

  do(t: Tree): void {
    const m = member(t, this.target);
    const nodes = Object.values(t.nodes).filter((n): n is WbsNode => n?.responsible === m.id);
    const risks = t.risks.filter((r) => r.owner === m.id);
    this.removed = { member: m, index: t.team.indexOf(m), nodes, risks };
    for (const n of nodes) {
      Reflect.deleteProperty(n, 'responsible');
    }
    for (const r of risks) {
      r.owner = '';
    }
    t.team.splice(this.removed.index, 1);
  }

  undo(t: Tree): void {
    const { member: m, index, nodes, risks } = this.removed!;
    t.team.splice(index, 0, m);
    for (const n of nodes) {
      n.responsible = m.id;
    }
    for (const r of risks) {
      r.owner = m.id;
    }
  }
}
