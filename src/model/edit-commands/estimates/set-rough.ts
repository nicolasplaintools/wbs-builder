import { ModelError, canSetRough, element, validEffort, type Effort, type Tree } from '../../tree.js';
import type { Command } from '../command.js';
import { msg } from '../../../i18n/index.js';

// the rough estimate of a planning package; null clears it
export class SetRough implements Command {
  readonly label = 'Set rough estimate';
  private before: Effort | null = null;

  constructor(private readonly target: string, private readonly effort: Effort | null) {}

  do(t: Tree): void {
    if (!canSetRough(t, this.target)) {
      throw new ModelError(msg.edit.roughNotHere);
    }
    if (!validEffort(this.effort)) {
      throw new ModelError(msg.edit.badEffort);
    }
    const n = element(t, this.target);
    this.before = n.roughEffort ?? null;
    n.roughEffort = this.effort;
  }

  undo(t: Tree): void {
    element(t, this.target).roughEffort = this.before;
  }
}
