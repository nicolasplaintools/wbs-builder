import {
  ModelError, attach, canAddElement, detach, dropNode, makeElement, type ElementNode, type Effort, type Tree,
} from '../../tree.js';
import type { Command } from '../command.js';
import { giveRough, requireName, takeRough } from './node-helpers.js';
import { msg } from '../../../i18n/index.js';

export class AddElement implements Command {
  readonly label = 'Add package';
  private n: ElementNode | undefined;
  private rough: Effort | null = null;
  private readonly index: number | undefined;

  constructor(private readonly parentId: string, private readonly name: string, index?: number) {
    this.index = index;
  }

  get id(): string | undefined {
    return this.n?.id;
  }

  do(t: Tree): void {
    if (!canAddElement(t, this.parentId)) {
      throw new ModelError(msg.edit.noPackagesHere);
    }
    this.n ??= makeElement(t, requireName(this.name));
    this.rough = takeRough(t, this.parentId);
    attach(t, this.parentId, this.n, this.index);
  }

  undo(t: Tree): void {
    const n = this.n!;
    detach(t, n.id);
    dropNode(t, n.id);
    giveRough(t, this.parentId, this.rough);
  }
}
