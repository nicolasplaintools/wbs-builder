// What the progress commands share: finding activities and saving their recorded values for undo.
import { ModelError, node, subtreeIds, type ActivityNode, type Effort, type Tree } from '../../tree.js';
import { ACT } from '../../vocab.js';
import { msg } from '../../../i18n/index.js';

export type Saved = { n: ActivityNode; actual: Effort | null | undefined; remaining: Effort | null | undefined };

export const activity = (t: Tree, id: string): ActivityNode => {
  const n = node(t, id);
  if (n.type !== ACT) {
    throw new ModelError(msg.edit.progressOnActivities);
  }
  return n;
};

export const save = (list: ActivityNode[]): Saved[] =>
  list.map((n) => ({ n, actual: n.actual, remaining: n.remaining }));

export const restore = (saved: Saved[]): void => {
  for (const { n, actual, remaining } of saved) {
    n.actual = actual;
    n.remaining = remaining;
  }
};

// the activities at or below a node
export const activitiesBelow = (t: Tree, id: string): ActivityNode[] =>
  subtreeIds(t, id).map((i) => node(t, i)).filter((n): n is ActivityNode => n.type === ACT);
