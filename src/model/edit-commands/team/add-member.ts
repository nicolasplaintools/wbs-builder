import { ModelError, type Member, type Tree } from '../../tree.js';
import { checkedMember, type MemberFields } from '../../team.js';
import type { Command } from '../command.js';
import { msg } from '../../../i18n/index.js';

// the id is given up front, so a command that assigns the new member can be made before this one runs
export class AddMember implements Command {
  readonly label = 'Add team member';
  private made: Member | undefined;

  constructor(readonly id: string, private readonly fields: MemberFields) {}

  do(t: Tree): void {
    const f = checkedMember(this.fields);
    if (!f.name) {
      throw new ModelError(msg.edit.memberName);
    }
    this.made ??= { id: this.id, name: f.name, role: f.role ?? '' };
    t.team.push(this.made);
  }

  undo(t: Tree): void {
    t.team = t.team.filter((m) => m !== this.made);
  }
}
