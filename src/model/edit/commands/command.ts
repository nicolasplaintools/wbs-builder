// One undoable edit, and the helpers the edits share.
import { ModelError, element, type Effort, type Tree } from '../../tree.js';

// one undoable edit; `id` is the node a command created, when it created one
export interface Command {
  label: string;
  readonly id?: string | undefined;
  do(t: Tree): void;
  undo(t: Tree): void;
}

export const requireName = (name: string | null | undefined): string => {
  const s = (name ?? '').trim();
  if (!s) {
    throw new ModelError('A name is required.');
  }
  return s;
};

// a planning package that gains a child stops being one: its rough estimate gives way (undo brings it back)
export const takeRough = (t: Tree, parentId: string): Effort | null => {
  const p = element(t, parentId);
  const had = p.roughEffort ?? null;
  p.roughEffort = null;
  return had;
};

export const giveRough = (t: Tree, parentId: string, had: Effort | null): void => {
  element(t, parentId).roughEffort = had;
};
