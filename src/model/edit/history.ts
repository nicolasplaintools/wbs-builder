// The undo and redo stacks of one project: every edit goes through execute.
import type { Command } from './commands/command.js';
import type { Tree } from '../tree.js';

export class History {
  readonly tree: Tree;
  readonly limit: number;
  readonly undoStack: Command[] = [];
  readonly redoStack: Command[] = [];
  readonly listeners = new Set<(h: History) => void>();

  constructor(tree: Tree, { limit = 200 }: { limit?: number } = {}) {
    this.tree = tree;
    this.limit = limit;
  }

  onChange(fn: (h: History) => void): () => boolean {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  execute<C extends Command>(cmd: C): C {
    cmd.do(this.tree); // throws before anything is recorded if the command is invalid
    this.undoStack.push(cmd);
    if (this.undoStack.length > this.limit) {
      this.undoStack.shift();
    }
    this.redoStack.length = 0;
    this.#notify();
    return cmd;
  }

  get canUndo() {
    return this.undoStack.length > 0;
  }
  get canRedo() {
    return this.redoStack.length > 0;
  }

  undo(): boolean {
    const cmd = this.undoStack.pop();
    if (!cmd) {
      return false;
    }
    cmd.undo(this.tree);
    this.redoStack.push(cmd);
    this.#notify();
    return true;
  }

  // takes the last step back and forgets it: no redo entry (a cancelled "add")
  discardLast(): boolean {
    const cmd = this.undoStack.pop();
    if (!cmd) {
      return false;
    }
    cmd.undo(this.tree);
    this.#notify();
    return true;
  }

  redo(): boolean {
    const cmd = this.redoStack.pop();
    if (!cmd) {
      return false;
    }
    cmd.do(this.tree);
    this.undoStack.push(cmd);
    this.#notify();
    return true;
  }

  #notify() {
    for (const fn of this.listeners) {
      fn(this);
    }
  }
}

