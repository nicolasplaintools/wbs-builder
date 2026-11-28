import { ModelError, canSetRough, element, validEffort, type Effort, type Tree } from '../../tree.js';
import type { Command } from '../command.js';

// the rough estimate of a planning package; null clears it
export class SetRough implements Command {
  readonly label = 'Set rough estimate';
  private before: Effort | null = null;

  constructor(private readonly target: string, private readonly effort: Effort | null) {}

  do(t: Tree): void {
    if (!canSetRough(t, this.target)) {
      throw new ModelError('Only a package without activities or child packages takes a rough estimate.');
    }
    if (!validEffort(this.effort)) {
      throw new ModelError('Invalid effort.');
    }
    const n = element(t, this.target);
    this.before = n.roughEffort ?? null;
    n.roughEffort = this.effort;
  }

  undo(t: Tree): void {
    element(t, this.target).roughEffort = this.before;
  }
}
