import type { Risk, Tree } from '../../tree.js';
import { risk } from '../../risks.js';
import type { Command } from '../command.js';

export class RemoveRisk implements Command {
  readonly label = 'Delete risk';
  private removed: { risk: Risk; index: number } | undefined;

  constructor(private readonly target: string) {}

  do(t: Tree): void {
    const r = risk(t, this.target);
    this.removed = { risk: r, index: t.risks.indexOf(r) };
    t.risks.splice(this.removed.index, 1);
  }

  undo(t: Tree): void {
    t.risks.splice(this.removed!.index, 0, this.removed!.risk);
  }
}
