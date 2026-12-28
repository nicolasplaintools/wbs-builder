import { ModelError, validEffort, type Effort, type Tree } from '../../tree.js';
import type { Command } from '../command.js';
import { activity, restore, save, type Saved } from './progress-state.js';
import { msg } from '../../../i18n/index.js';

export interface ProgressPatch { actual?: Effort | null; remaining?: Effort | null }

// a value of null clears; a key left out is untouched
export class SetProgress implements Command {
  readonly label = 'Set progress';
  private saved: Saved[] = [];

  constructor(private readonly target: string, private readonly patch: ProgressPatch) {}

  do(t: Tree): void {
    const { patch } = this;
    const n = activity(t, this.target);
    for (const v of [patch.actual, patch.remaining]) {
      if (v !== undefined && !validEffort(v)) {
        throw new ModelError(msg.edit.badEffort);
      }
    }
    this.saved = save([n]);
    if (patch.actual !== undefined) {
      n.actual = patch.actual;
    }
    if (patch.remaining !== undefined) {
      n.remaining = patch.remaining;
    }
  }

  undo(): void {
    restore(this.saved);
  }
}
