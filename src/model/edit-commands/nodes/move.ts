import { ModelError, attach, canMove, detach, node, type Effort, type Tree } from '../../tree.js';
import type { Command } from '../command.js';
import { giveRough, takeRough } from './node-helpers.js';

// index = position among the new parent's children after the node has been taken out
export class Move implements Command {
  readonly label = 'Move';
  private from: { pid: string; index: number } | undefined;
  private rough: Effort | null = null;
  private readonly index: number | undefined;

  constructor(private readonly target: string, private readonly newParentId: string, index?: number) {
    this.index = index;
  }

  do(t: Tree): void {
    const check = canMove(t, this.target, this.newParentId);
    if (!check.ok) {
      throw new ModelError(check.reason);
    }
    const from = detach(t, this.target);
    this.from = from;
    this.rough = from.pid === this.newParentId ? null : takeRough(t, this.newParentId);
    attach(t, this.newParentId, node(t, this.target), this.index);
  }

  undo(t: Tree): void {
    const from = this.from!;
    detach(t, this.target);
    attach(t, from.pid, node(t, this.target), from.index);
    if (from.pid !== this.newParentId) {
      giveRough(t, this.newParentId, this.rough);
    }
  }
}
