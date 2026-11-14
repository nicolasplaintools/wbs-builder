// Edits of recorded progress (actual and remaining effort of activities). Each is one undoable step.
import type { Command } from './commands.js';
import { ModelError, node, subtreeIds, validEffort, type ActivityNode, type Effort, type Tree,
  type WbsNode } from './tree.js';
import { ACT } from './vocab.js';

export interface ProgressPatch { actual?: Effort | null; remaining?: Effort | null }
type Saved = { n: ActivityNode; actual: Effort | null | undefined; remaining: Effort | null | undefined };

const activity = (t: Tree, id: string): ActivityNode => {
  const n = node(t, id);
  if (n.type !== ACT) {
    throw new ModelError('Only activities carry progress.');
  }
  return n;
};
const save = (list: ActivityNode[]): Saved[] => list.map((n) => ({ n, actual: n.actual, remaining: n.remaining }));
const restore = (saved: Saved[]): void => {
  for (const { n, actual, remaining } of saved) {
    n.actual = actual; n.remaining = remaining;
  }
};

// the activities at or below a node
const activitiesBelow = (t: Tree, id: string): ActivityNode[] =>
  subtreeIds(t, id).map((i) => node(t, i)).filter((n): n is ActivityNode => n.type === ACT);

// a value of null clears; a key left out is untouched
export function setProgress(id: string, patch: ProgressPatch): Command {
  let saved: Saved[] = [];
  return {
    label: 'Set progress',
    do(t: Tree) {
      const n = activity(t, id);
      for (const v of [patch.actual, patch.remaining]) {
        if (v !== undefined && !validEffort(v)) {
          throw new ModelError('Invalid effort.');
        }
      }
      saved = save([n]);
      if (patch.actual !== undefined) {
        n.actual = patch.actual;
      }
      if (patch.remaining !== undefined) {
        n.remaining = patch.remaining;
      }
    },
    undo() {
      restore(saved);
    },
  };
}

// remaining = 0. An activity with nothing recorded gets its planned effort as actual first. On a package, every
// activity below it that is not done yet.
// the planned effort that marking this node done takes as its actual, when nothing is recorded; else null
export function assumedActual(n: WbsNode): Effort | null {
  return n.type === ACT && !n.actual && n.remaining?.value !== 0 ? n.effort : null;
}

export function markDone(id: string): Command {
  let saved: Saved[] = [];
  return {
    label: 'Mark done',
    do(t: Tree) {
      const targets = activitiesBelow(t, id);
      if (!targets.length) {
        throw new ModelError('There are no activities to mark as done.');
      }
      saved = save(targets);
      for (const n of targets) {
        if (n.remaining?.value === 0) {
          continue;
        }
        if (!n.actual && n.effort) {
          n.actual = { ...n.effort };
        }
        n.remaining = { value: 0, unit: n.effort?.unit ?? t.settings.displayUnit };
      }
    },
    undo() {
      restore(saved);
    },
  };
}

// a finished activity goes back to a derived remaining effort
export function reopen(id: string): Command {
  let saved: Saved[] = [];
  return {
    label: 'Reopen',
    do(t: Tree) {
      const n = activity(t, id);
      saved = save([n]);
      n.remaining = null;
    },
    undo() {
      restore(saved);
    },
  };
}

export function clearProgress(id: string): Command {
  let saved: Saved[] = [];
  return {
    label: 'Clear progress',
    do(t: Tree) {
      const n = activity(t, id);
      saved = save([n]);
      n.actual = null;
      n.remaining = null;
    },
    undo() {
      restore(saved);
    },
  };
}
