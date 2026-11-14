// Every edit is a command with do/undo, so undo, redo and autosave share one path.
import {
  ModelError, UNITS, attach, canAddActivity, canAddElement, canMove, canSetRough, detach, dropNode, element,
  makeActivity, makeElement, node, removeSubtree, restoreSubtree, validEffort, validHoursPerDay,
  type ActivityNode, type ElementNode, type Effort, type Removed, type Settings, type Tree,
} from './tree.js';
import { ACT } from './vocab.js';

// one undoable edit; `id` is the node a command created, when it created one
export interface Command {
  label: string;
  readonly id?: string | undefined;
  do(t: Tree): void;
  undo(t: Tree): void;
}

const cleanName = (name: string | null | undefined): string => {
  const s = (name ?? '').trim();
  if (!s) {
    throw new ModelError('A name is required.');
  }
  return s;
};

// a planning package that gains a child stops being one: its rough estimate gives way (undo brings it back)
const takeRough = (t: Tree, parentId: string): Effort | null => {
  const p = element(t, parentId);
  const had = p.roughEffort ?? null;
  p.roughEffort = null;
  return had;
};
const giveRough = (t: Tree, parentId: string, had: Effort | null): void => {
  element(t, parentId).roughEffort = had;
};

export function addElement(parentId: string, name: string, index?: number): Command {
  let n: ElementNode | undefined;
  let rough: Effort | null = null;
  return {
    label: 'Add package',
    get id() {
      return n?.id;
    },
    do(t: Tree) {
      if (!canAddElement(t, parentId)) {
        throw new ModelError('This node cannot take child packages.');
      }
      n ??= makeElement(t, cleanName(name));
      rough = takeRough(t, parentId);
      attach(t, parentId, n, index);
    },
    undo(t: Tree) {
      detach(t, n!.id);
      dropNode(t, n!.id);
      giveRough(t, parentId, rough);
    },
  };
}

export function addActivity(parentId: string, name: string, effort: Effort | null = null, index?: number): Command {
  let n: ActivityNode | undefined;
  let rough: Effort | null = null;
  return {
    label: 'Add activity',
    get id() {
      return n?.id;
    },
    do(t: Tree) {
      if (!canAddActivity(t, parentId)) {
        throw new ModelError('This node cannot take activities.');
      }
      if (!validEffort(effort)) {
        throw new ModelError('Invalid effort.');
      }
      n ??= makeActivity(t, cleanName(name), effort);
      rough = takeRough(t, parentId);
      attach(t, parentId, n, index);
    },
    undo(t: Tree) {
      detach(t, n!.id);
      dropNode(t, n!.id);
      giveRough(t, parentId, rough);
    },
  };
}

export function rename(id: string, name: string): Command {
  let before = '';
  return {
    label: 'Rename',
    do(t: Tree) {
      const next = cleanName(name);
      before = node(t, id).name;
      node(t, id).name = next;
    },
    undo(t: Tree) {
      node(t, id).name = before;
    },
  };
}

export function remove(id: string): Command {
  let removed: Removed | undefined;
  return {
    label: 'Delete',
    do(t: Tree) {
      if (id === t.rootId) {
        throw new ModelError('The project root cannot be deleted.');
      }
      node(t, id);
      removed = removeSubtree(t, id);
    },
    undo(t: Tree) {
      restoreSubtree(t, removed!);
    },
  };
}

// index = position among the new parent's children after the node has been taken out
export function move(id: string, newParentId: string, index?: number): Command {
  let from: { pid: string; index: number } | undefined;
  let rough: Effort | null = null;
  return {
    label: 'Move',
    do(t: Tree) {
      const check = canMove(t, id, newParentId);
      if (!check.ok) {
        throw new ModelError(check.reason);
      }
      from = detach(t, id);
      rough = from.pid === newParentId ? null : takeRough(t, newParentId);
      attach(t, newParentId, node(t, id), index);
    },
    undo(t: Tree) {
      detach(t, id);
      attach(t, from!.pid, node(t, id), from!.index);
      if (from!.pid !== newParentId) {
        giveRough(t, newParentId, rough);
      }
    },
  };
}

export function setEffort(id: string, effort: Effort | null): Command {
  let before: Effort | null = null;
  return {
    label: 'Set effort',
    do(t: Tree) {
      const n = node(t, id);
      if (n.type !== ACT) {
        throw new ModelError('Only activities carry effort.');
      }
      if (!validEffort(effort)) {
        throw new ModelError('Invalid effort.');
      }
      before = n.effort;
      n.effort = effort;
    },
    undo(t: Tree) {
      const n = node(t, id); if (n.type === ACT) {
        n.effort = before;
      }
    },
  };
}

// the rough estimate of a planning package; null clears it
export function setRough(id: string, effort: Effort | null): Command {
  let before: Effort | null = null;
  return {
    label: 'Set rough estimate',
    do(t: Tree) {
      if (!canSetRough(t,
        id)) {
        throw new ModelError('Only a package without activities or child packages takes a rough estimate.');
      }
      if (!validEffort(effort)) {
        throw new ModelError('Invalid effort.');
      }
      const n = element(t, id);
      before = n.roughEffort ?? null;
      n.roughEffort = effort;
    },
    undo(t: Tree) {
      element(t, id).roughEffort = before;
    },
  };
}

export function setSettings(patch: Partial<Settings>): Command {
  let before: Settings | undefined;
  return {
    label: 'Change settings',
    do(t: Tree) {
      const next = { ...t.settings, ...patch };
      if (!validHoursPerDay(next.hoursPerDay)) {
        throw new ModelError('Hours per day must be a number above 0 and up to 24.');
      }
      if (!UNITS.includes(next.displayUnit)) {
        throw new ModelError('Unknown unit.');
      }
      before = t.settings;
      t.settings = next;
    },
    undo(t: Tree) {
      t.settings = before!;
    },
  };
}

// several commands as one undo step; if one fails, the ones already done are rolled back
export function composite(label: string, cmds: Command[]): Command {
  return {
    label,
    get id() {
      return cmds.find((c) => c.id)?.id;
    },
    do(t: Tree) {
      const done: Command[] = [];
      try {
        for (const c of cmds) {
          c.do(t); done.push(c);
        }
      }
      catch (e) {
        done.reverse();
        done.forEach((c) => c.undo(t));
        throw e;
      }
    },
    undo(t: Tree) {
      [...cmds].reverse().forEach((c) => c.undo(t));
    },
  };
}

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

