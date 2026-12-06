import { checkedMember, member, type MemberFields } from '../../team.js';
import type { Member, Tree } from '../../tree.js';
import type { Command } from '../command.js';

export class EditMember implements Command {
  readonly label = 'Edit team member';
  private before: Member | undefined;

  constructor(private readonly target: string, private readonly patch: MemberFields) {}

  do(t: Tree): void {
    const m = member(t, this.target);
    const next = checkedMember(this.patch);
    this.before = { ...m };
    Object.assign(m, next);
  }

  undo(t: Tree): void {
    Object.assign(member(t, this.target), this.before);
  }
}
