import type { Tree } from '../../tree.js';
import type { Command } from '../command.js';
import { activity, restore, save, type Saved } from './progress-state.js';

export class ClearProgress implements Command {
  readonly label = 'Clear progress';
  private saved: Saved[] = [];

  constructor(private readonly target: string) {}

  do(t: Tree): void {
    const n = activity(t, this.target);
    this.saved = save([n]);
    n.actual = null;
    n.remaining = null;
  }

  undo(): void {
    restore(this.saved);
  }
}
