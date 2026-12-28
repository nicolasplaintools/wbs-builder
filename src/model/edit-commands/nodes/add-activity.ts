import {
  ModelError, attach, canAddActivity, detach, dropNode, makeActivity, validEffort, type ActivityNode, type Effort,
  type Tree,
} from '../../tree.js';
import type { Command } from '../command.js';
import { giveRough, requireName, takeRough } from './node-helpers.js';
import { msg } from '../../../i18n/index.js';

export interface NewActivity { parentId: string; name: string; effort: Effort | null; index?: number }

export class AddActivity implements Command {
  readonly label = 'Add activity';
  private n: ActivityNode | undefined;
  private rough: Effort | null = null;

  constructor(private readonly spec: NewActivity) {}

  get id(): string | undefined {
    return this.n?.id;
  }

  do(t: Tree): void {
    const { parentId, name, effort, index } = this.spec;
    if (!canAddActivity(t, parentId)) {
      throw new ModelError(msg.edit.noActivitiesHere);
    }
    if (!validEffort(effort)) {
      throw new ModelError(msg.edit.badEffort);
    }
    this.n ??= makeActivity(t, requireName(name), effort);
    this.rough = takeRough(t, parentId);
    attach(t, parentId, this.n, index);
  }

  undo(t: Tree): void {
    const n = this.n!;
    detach(t, n.id);
    dropNode(t, n.id);
    giveRough(t, this.spec.parentId, this.rough);
  }
}
