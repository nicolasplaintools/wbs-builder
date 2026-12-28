import { ModelError, node, validEffort, type Effort, type Tree } from '../../tree.js';
import { ACT } from '../../vocab.js';
import type { Command } from '../command.js';
import { msg } from '../../../i18n/index.js';

export class SetEffort implements Command {
  readonly label = 'Set effort';
  private before: Effort | null = null;

  constructor(private readonly target: string, private readonly effort: Effort | null) {}

  do(t: Tree): void {
    const n = node(t, this.target);
    if (n.type !== ACT) {
      throw new ModelError(msg.edit.effortOnActivities);
    }
    if (!validEffort(this.effort)) {
      throw new ModelError(msg.edit.badEffort);
    }
    this.before = n.effort;
    n.effort = this.effort;
  }

  undo(t: Tree): void {
    const n = node(t, this.target);
    if (n.type === ACT) {
      n.effort = this.before;
    }
  }
}
