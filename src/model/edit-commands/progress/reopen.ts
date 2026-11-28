import type { Tree } from '../../tree.js';
import type { Command } from '../command.js';
import { activity, restore, save, type Saved } from './progress-state.js';

// a finished activity goes back to a derived remaining effort
export class Reopen implements Command {
  readonly label = 'Reopen';
  private saved: Saved[] = [];

  constructor(private readonly target: string) {}

  do(t: Tree): void {
    const n = activity(t, this.target);
    this.saved = save([n]);
    n.remaining = null;
  }

  undo(): void {
    restore(this.saved);
  }
}
