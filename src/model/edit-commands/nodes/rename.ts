import { node, type Tree } from '../../tree.js';
import type { Command } from '../command.js';
import { requireName } from './node-helpers.js';

export class Rename implements Command {
  readonly label = 'Rename';
  private before = '';

  constructor(private readonly target: string, private readonly name: string) {}

  do(t: Tree): void {
    const next = requireName(this.name);
    this.before = node(t, this.target).name;
    node(t, this.target).name = next;
  }

  undo(t: Tree): void {
    node(t, this.target).name = this.before;
  }
}
