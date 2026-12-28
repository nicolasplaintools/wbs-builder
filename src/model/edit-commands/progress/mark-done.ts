import { ModelError, type Tree } from '../../tree.js';
import type { Command } from '../command.js';
import { activitiesBelow, restore, save, type Saved } from './progress-state.js';
import { msg } from '../../../i18n/index.js';

// remaining = 0. An activity with nothing recorded gets its planned effort as actual first. On a package, every
// activity below it that is not done yet.
export class MarkDone implements Command {
  readonly label = 'Mark done';
  private saved: Saved[] = [];

  constructor(private readonly target: string) {}

  do(t: Tree): void {
    const targets = activitiesBelow(t, this.target);
    if (!targets.length) {
      throw new ModelError(msg.edit.nothingToMark);
    }
    this.saved = save(targets);
    for (const n of targets) {
      if (n.remaining?.value === 0) {
        continue;
      }
      if (!n.actual && n.effort) {
        n.actual = { ...n.effort };
      }
      n.remaining = { value: 0, unit: n.effort?.unit ?? t.settings.displayUnit };
    }
  }

  undo(): void {
    restore(this.saved);
  }
}
