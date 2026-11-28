import type { Tree } from '../../tree.js';
import type { Command } from './command.js';

// several commands as one undo step; if one fails, the ones already done are rolled back
export class Composite implements Command {
  constructor(readonly label: string, private readonly cmds: Command[]) {}

  get id(): string | undefined {
    return this.cmds.find((c) => c.id)?.id;
  }

  do(t: Tree): void {
    const done: Command[] = [];
    try {
      for (const c of this.cmds) {
        c.do(t);
        done.push(c);
      }
    }
    catch (e) {
      done.reverse();
      done.forEach((c) => c.undo(t));
      throw e;
    }
  }

  undo(t: Tree): void {
    [...this.cmds].reverse().forEach((c) => c.undo(t));
  }
}
