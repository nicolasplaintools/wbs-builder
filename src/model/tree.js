// The WBS tree: the single source of truth. Kinds, codes and totals are derived elsewhere, never stored.

export class ModelError extends Error {}

export const UNITS = ['ph', 'pd'];
export const NAME_MAX = 200;

// one line, no tabs or zero-width characters, trimmed, at most NAME_MAX characters ('' when nothing visible is left)
export const cleanName = (s) =>
  String(s ?? '').replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').replace(/[\t\r\n\v\f]+/g, ' ').trim().slice(0, NAME_MAX).trimEnd();

export function createTree(projectName, { hoursPerDay = 8, displayUnit = 'pd' } = {}) {
  const tree = {
    settings: { hoursPerDay, displayUnit },
    nodes: {},
    rootId: null,
    seq: 0,
    parents: new Map(), // id -> parent id; derived, rebuilt on load, never saved
  };
  const root = makeElement(tree, projectName);
  tree.rootId = root.id;
  attach(tree, null, root);
  attach(tree, root.id, makeElement(tree, 'New element'));
  return tree;
}

export function newId(tree) {
  let id;
  do id = 'n_' + (++tree.seq).toString(36);
  while (tree.nodes[id]);
  return id;
}

export function makeElement(tree, name) {
  return { id: newId(tree), type: 'element', name, children: [], collapsed: false, roughEffort: null };
}

export function makeActivity(tree, name, effort = null) {
  return { id: newId(tree), type: 'activity', name, effort };
}

export function node(tree, id) {
  const n = tree.nodes[id];
  if (!n) throw new ModelError(`unknown node ${id}`);
  return n;
}

export const parentOf = (tree, id) => tree.parents.get(id) ?? null;

// 'elements' | 'activities' | 'none': what an element currently holds
export function childMode(tree, id) {
  const n = node(tree, id);
  if (n.type !== 'element' || n.children.length === 0) return 'none';
  return node(tree, n.children[0]).type === 'activity' ? 'activities' : 'elements';
}

// 'project' | 'summary' | 'workPackage' | 'planningPackage' | 'activity'
export function kind(tree, id) {
  if (node(tree, id).type === 'activity') return 'activity';
  if (id === tree.rootId) return 'project';
  const mode = childMode(tree, id);
  return mode === 'elements' ? 'summary' : mode === 'activities' ? 'workPackage' : 'planningPackage';
}

export function level(tree, id) {
  let l = 1;
  for (let p = parentOf(tree, id); p; p = parentOf(tree, p)) l++;
  return l;
}

export function isDescendant(tree, id, ancestorId) {
  for (let p = parentOf(tree, id); p; p = parentOf(tree, p)) if (p === ancestorId) return true;
  return false;
}

// preorder list of ids in the subtree, node included
export function subtreeIds(tree, id) {
  const out = [];
  const walk = (i) => {
    out.push(i);
    const n = node(tree, i);
    if (n.type === 'element') n.children.forEach(walk);
  };
  walk(id);
  return out;
}

export const canAddElement = (tree, parentId) =>
  node(tree, parentId).type === 'element' && childMode(tree, parentId) !== 'activities';

// the project root is the total deliverable and holds WBS elements only
export const canAddActivity = (tree, parentId) =>
  node(tree, parentId).type === 'element' && parentId !== tree.rootId && childMode(tree, parentId) !== 'elements';

// a rough top-down estimate belongs to a planning package: a childless element that is not the project
export const canSetRough = (tree, id) =>
  node(tree, id).type === 'element' && id !== tree.rootId && node(tree, id).children.length === 0;

// { ok: true } or { ok: false, reason }
export function canMove(tree, id, newParentId) {
  const n = node(tree, id);
  if (id === tree.rootId) return { ok: false, reason: 'The project root cannot be moved.' };
  const target = node(tree, newParentId);
  if (target.type === 'activity') return { ok: false, reason: 'Nothing can be dropped onto an activity.' };
  if (id === newParentId || isDescendant(tree, newParentId, id)) {
    return { ok: false, reason: 'A node cannot move into its own subtree.' };
  }
  const sameParent = parentOf(tree, id) === newParentId;
  if (n.type === 'element' && !sameParent && !canAddElement(tree, newParentId)) {
    return { ok: false, reason: 'A work package holds activities, so it cannot take child packages.' };
  }
  if (n.type === 'activity' && !sameParent && !canAddActivity(tree, newParentId)) {
    return { ok: false, reason: 'Activities go only onto work packages or planning packages.' };
  }
  return { ok: true };
}

export const validHoursPerDay = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 24;

export function validEffort(effort) {
  return (
    effort === null ||
    (!!effort && Number.isFinite(effort.value) && effort.value >= 0 && UNITS.includes(effort.unit))
  );
}

// ---- primitives used by commands and loaders ----

export function attach(tree, parentId, n, index) {
  tree.nodes[n.id] = n;
  if (parentId === null) return;
  const parent = node(tree, parentId);
  parent.children.splice(index ?? parent.children.length, 0, n.id);
  tree.parents.set(n.id, parentId);
}

// removes the node (not its descendants' records) from its parent; returns where it was
export function detach(tree, id) {
  const pid = parentOf(tree, id);
  const parent = node(tree, pid);
  const index = parent.children.indexOf(id);
  parent.children.splice(index, 1);
  tree.parents.delete(id);
  return { pid, index };
}

export function removeSubtree(tree, id) {
  const ids = subtreeIds(tree, id);
  const records = ids.map((i) => ({ n: tree.nodes[i], pid: parentOf(tree, i) }));
  const at = detach(tree, id);
  for (const i of ids) {
    delete tree.nodes[i];
    tree.parents.delete(i);
  }
  return { at, records };
}

export function restoreSubtree(tree, { at, records }) {
  for (const { n, pid } of records) {
    tree.nodes[n.id] = n;
    if (pid !== null) tree.parents.set(n.id, pid);
  }
  node(tree, at.pid).children.splice(at.index, 0, records[0].n.id);
}

export function setCollapsed(tree, id, collapsed) {
  const n = node(tree, id);
  if (n.type === 'element') n.collapsed = !!collapsed;
}
