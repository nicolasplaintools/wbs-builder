import type { Risk, Tree } from '../../tree.js';
import { checkedFields, risk } from '../../risks.js';
import { requireMember } from '../../team.js';
import type { Command } from '../command.js';

export type RiskPatch = Partial<Omit<Risk, 'id' | 'nodeId'>>;

export class EditRisk implements Command {
  readonly label = 'Edit risk';
  private before: Risk | undefined;

  constructor(private readonly target: string, private readonly patch: RiskPatch) {}

  do(t: Tree): void {
    const r = risk(t, this.target);
    const next = checkedFields(this.patch);
    if (next.owner) {
      requireMember(t, next.owner);
    }
    this.before = { ...r };
    Object.assign(r, next);
  }

  undo(t: Tree): void {
    Object.assign(risk(t, this.target), this.before);
  }
}
