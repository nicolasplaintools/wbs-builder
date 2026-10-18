// Every edit is a command with do/undo, so undo, redo and autosave share one path.
import {
  ModelError, UNITS, attach, canAddActivity, canAddElement, canMove, detach, kind, makeActivity,
  makeElement, node, removeSubtree, restoreSubtree, validEffort,
} from './tree.js';

const cleanName = (name) => {
  const s = String(name ?? '').trim();
  if (!s) throw new ModelError('A name is required.');
  return s;
};

export function addElement(parentId, name, index) {
  let n;
  return {
    label: 'Add element',
    get id() { return n?.id; },
    do(t) {
      if (!canAddElement(t, parentId)) throw new ModelError('This node cannot take child elements.');
      n ??= makeElement(t, cleanName(name));
      attach(t, parentId, n, index);
    },
    undo(t) {
      detach(t, n.id);
      delete t.nodes[n.id];
    },
  };
}

export function addActivity(parentId, name, effort = null, index) {
  let n;
  return {
    label: 'Add activity',
    get id() { return n?.id; },
    do(t) {
      if (!canAddActivity(t, parentId)) throw new ModelError('This node cannot take activities.');
      if (!validEffort(effort)) throw new ModelError('Invalid effort.');
      n ??= makeActivity(t, cleanName(name), effort);
      attach(t, parentId, n, index);
    },
    undo(t) {
      detach(t, n.id);
      delete t.nodes[n.id];
    },
  };
}

export function rename(id, name) {
  let before;
  return {
    label: 'Rename',
    do(t) {
      const next = cleanName(name);
      before = node(t, id).name;
      node(t, id).name = next;
    },
    undo(t) { node(t, id).name = before; },
  };
}

export function remove(id) {
  let removed;
  return {
    label: 'Delete',
    do(t) {
      if (id === t.rootId) throw new ModelError('The project root cannot be deleted.');
      node(t, id);
      removed = removeSubtree(t, id);
    },
    undo(t) { restoreSubtree(t, removed); },
  };
}

// index = position among the new parent's children after the node has been taken out
export function move(id, newParentId, index) {
  let from;
  return {
    label: 'Move',
    do(t) {
      const check = canMove(t, id, newParentId);
      if (!check.ok) throw new ModelError(check.reason);
      from = detach(t, id);
      attach(t, newParentId, node(t, id), index);
    },
    undo(t) {
      detach(t, id);
      attach(t, from.pid, node(t, id), from.index);
    },
  };
}

export function setEffort(id, effort) {
  let before;
  return {
    label: 'Set effort',
    do(t) {
      const n = node(t, id);
      if (n.type !== 'activity') throw new ModelError('Only activities carry effort.');
      if (!validEffort(effort)) throw new ModelError('Invalid effort.');
      before = n.effort;
      n.effort = effort;
    },
    undo(t) { node(t, id).effort = before; },
  };
}

// rough top-down estimate, only on planning packages
export function setRoughEffort(id, effort) {
  let before;
  return {
    label: 'Set rough estimate',
    do(t) {
      if (kind(t, id) !== 'planningPackage') throw new ModelError('Only planning packages take a rough estimate.');
      if (!validEffort(effort)) throw new ModelError('Invalid effort.');
      before = node(t, id).roughEffort;
      node(t, id).roughEffort = effort;
    },
    undo(t) { node(t, id).roughEffort = before; },
  };
}

export function setSettings(patch) {
  let before;
  return {
    label: 'Change settings',
    do(t) {
      const next = { ...t.settings, ...patch };
      if (!(next.hoursPerDay > 0) || !Number.isFinite(next.hoursPerDay)) throw new ModelError('Hours per day must be positive.');
      if (!UNITS.includes(next.displayUnit)) throw new ModelError('Unknown unit.');
      before = t.settings;
      t.settings = next;
    },
    undo(t) { t.settings = before; },
  };
}

// several commands as one undo step; if one fails, the ones already done are rolled back
export function composite(label, cmds) {
  return {
    label,
    get id() { return cmds.find((c) => c.id)?.id; },
    do(t) {
      const done = [];
      try {
        for (const c of cmds) { c.do(t); done.push(c); }
      } catch (e) {
        done.reverse().forEach((c) => c.undo(t));
        throw e;
      }
    },
    undo(t) { [...cmds].reverse().forEach((c) => c.undo(t)); },
  };
}

export class History {
  constructor(tree, { limit = 200 } = {}) {
    this.tree = tree;
    this.limit = limit;
    this.undoStack = [];
    this.redoStack = [];
    this.listeners = new Set();
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  execute(cmd) {
    cmd.do(this.tree); // throws before anything is recorded if the command is invalid
    this.undoStack.push(cmd);
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack.length = 0;
    this.#notify();
    return cmd;
  }

  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }

  undo() {
    const cmd = this.undoStack.pop();
    if (!cmd) return false;
    cmd.undo(this.tree);
    this.redoStack.push(cmd);
    this.#notify();
    return true;
  }

  redo() {
    const cmd = this.redoStack.pop();
    if (!cmd) return false;
    cmd.do(this.tree);
    this.undoStack.push(cmd);
    this.#notify();
    return true;
  }

  #notify() {
    for (const fn of this.listeners) fn(this);
  }
}

