// What the commands on nodes share: checking a name, and the rough estimate a package loses when it gains a child.
import { ModelError, element, type Effort, type Tree } from '../../tree.js';
import { msg } from '../../../i18n/index.js';

export const requireName = (name: string | null | undefined): string => {
  const s = (name ?? '').trim();
  if (!s) {
    throw new ModelError(msg.edit.nameRequired);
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
