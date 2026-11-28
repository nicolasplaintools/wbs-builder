import type { Tree } from '../tree.js';

// one undoable edit; `id` is the node a command created, when it created one
export interface Command {
  label: string;
  readonly id?: string | undefined;
  do(t: Tree): void;
  undo(t: Tree): void;
}
