import { requireMember } from '../../team.js';
import { node, type Tree } from '../../tree.js';
import type { Command } from '../command.js';

export class SetResponsible implements Command {
  readonly label = 'Set responsible';
  private before: string | undefined;

  // memberId null: nobody is responsible
  constructor(private readonly nodeId: string, private readonly memberId: string | null) {}

  do(t: Tree): void {
    const n = node(t, this.nodeId);
    const next = this.memberId === null ? null : requireMember(t, this.memberId);
    this.before = n.responsible;
    this.put(t, next ?? undefined);
  }

  undo(t: Tree): void {
    this.put(t, this.before);
  }

  private put(t: Tree, id: string | undefined): void {
    const n = node(t, this.nodeId);
    if (id === undefined) {
      Reflect.deleteProperty(n, 'responsible');
    }
    else {
      n.responsible = id;
    }
  }
}
