import { ModelError, node, removeSubtree, restoreSubtree, type Removed, type Tree } from '../../tree.js';
import type { Command } from '../command.js';

export class Remove implements Command {
  readonly label = 'Delete';
  private removed: Removed | undefined;

  constructor(private readonly target: string) {}

  do(t: Tree): void {
    if (this.target === t.rootId) {
      throw new ModelError('The project root cannot be deleted.');
    }
    node(t, this.target);
    this.removed = removeSubtree(t, this.target);
  }

  undo(t: Tree): void {
    restoreSubtree(t, this.removed!);
  }
}
