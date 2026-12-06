import { ACT, ELEM, PD, PH, PLAN, PP, PROJ, SUM, WP } from './vocab.js';
// The WBS tree: the single source of truth. Kinds, codes and totals are derived elsewhere, never stored.

export class ModelError extends Error {}

export type Unit = 'ph' | 'pd';
export interface Effort { value: number; unit: Unit }
export interface ElementNode {
  id: string;
  type: 'element';
  name: string;
  children: string[];
  collapsed: boolean;
  roughEffort: Effort | null;
  responsible?: string; // the id of a team member; none when absent
}
export interface ActivityNode {
  id: string;
  type: 'activity';
  name: string;
  effort: Effort | null;
  // progress, each in its own unit; missing or null = nothing recorded (remaining: derived from the plan)
  actual?: Effort | null;
  remaining?: Effort | null;
  responsible?: string; // the id of a team member; none when absent
  children?: undefined;
}
export type WbsNode = ElementNode | ActivityNode;
export interface Settings { hoursPerDay: number; displayUnit: Unit }
export type View = 'plan' | 'progress';
export type RiskStatus = 'open' | 'mitigated' | 'closed';
// a risk of one node; its score (probability x impact) is derived, never stored
export interface Risk {
  id: string;
  nodeId: string;
  title: string;
  probability: number; // 1..RISK_SCALE
  impact: number; // 1..RISK_SCALE
  status: RiskStatus;
  response: string; // what is done about it; '' when nothing
  owner: string; // the id of a team member; '' when nobody
}
// a person of the project team; nodes name one as responsible, risks as owner
export interface Member {
  id: string;
  name: string;
  role: string; // what the person does; '' when not given
}
export interface Tree {
  settings: Settings;
  nodes: Record<string, WbsNode | undefined>;
  rootId: string;
  view: View; // what the chart shows; saved with the project but not an undo step
  risks: Risk[]; // the risk register, in the order it was made
  team: Member[]; // the project team, in the order it was made
  seq: number;
  parents: Map<string, string>;
}
export type Kind = 'project' | 'summary' | 'workPackage' | 'planningPackage' | 'activity';
export type Verdict = { ok: true } | { ok: false; reason: string };

export const UNITS: readonly Unit[] = [PH, PD];
export const NAME_MAX = 200;

// one line, no tabs or zero-width characters, trimmed, at most NAME_MAX characters ('' when nothing visible is left)
export const cleanName = (s: string | null | undefined): string =>
  (s ?? '').replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').replace(/[\t\r\n\v\f]+/g, ' ').trim().slice(0,
    NAME_MAX).trimEnd();

export function createTree(projectName: string, { hoursPerDay = 8, displayUnit = PD }: Partial<Settings> = {}): Tree {
  const tree: Tree = {
    settings: { hoursPerDay, displayUnit },
    nodes: {},
    rootId: '',
    view: PLAN,
    risks: [],
    team: [],
    seq: 0,
    parents: new Map(), // id -> parent id; derived, rebuilt on load, never saved
  };
  const root = makeElement(tree, projectName);
  tree.rootId = root.id;
  attach(tree, null, root);
  attach(tree, root.id, makeElement(tree, 'New element'));
  return tree;
}

const ID_RADIX = 36;
export const MAX_HOURS_PER_DAY = 24;

export function newId(tree: Tree): string {
  let id;
  do {
    id = 'n_' + (++tree.seq).toString(ID_RADIX);
  }
  while (tree.nodes[id]);
  return id;
}

export function makeElement(tree: Tree, name: string): ElementNode {
  return { id: newId(tree), type: ELEM, name, children: [], collapsed: false, roughEffort: null };
}

export function makeActivity(tree: Tree, name: string, effort: Effort | null = null): ActivityNode {
  return { id: newId(tree), type: ACT, name, effort };
}

export function node(tree: Tree, id: string): WbsNode {
  const n = tree.nodes[id];
  if (!n) {
    throw new ModelError(`unknown node ${id}`);
  }
  return n;
}

// the node as an element; throws when it is an activity
export function element(tree: Tree, id: string): ElementNode {
  const n = node(tree, id);
  if (n.type !== ELEM) {
    throw new ModelError(`${id} is an activity`);
  }
  return n;
}

export const parentOf = (tree: Tree, id: string): string | null => tree.parents.get(id) ?? null;

// 'elements' | 'activities' | 'none': what an element currently holds
export function childMode(tree: Tree, id: string): 'elements' | 'activities' | 'none' {
  const n = node(tree, id);
  if (n.type !== ELEM || n.children.length === 0) {
    return 'none';
  }
  return node(tree, n.children[0]).type === ACT ? 'activities' : 'elements';
}

// 'project' | 'summary' | 'workPackage' | 'planningPackage' | 'activity'
export function kind(tree: Tree, id: string): Kind {
  if (node(tree, id).type === ACT) {
    return ACT;
  }
  if (id === tree.rootId) {
    return PROJ;
  }
  const mode = childMode(tree, id);
  return mode === 'elements' ? SUM : mode === 'activities' ? WP : PP;
}

export function level(tree: Tree, id: string): number {
  let l = 1;
  for (let p = parentOf(tree, id); p; p = parentOf(tree, p)) {
    l++;
  }
  return l;
}

export function isDescendant(tree: Tree, id: string, ancestorId: string): boolean {
  for (let p = parentOf(tree, id); p; p = parentOf(tree, p)) {
    if (p === ancestorId) {
      return true;
    }
  }
  return false;
}

// preorder list of ids in the subtree, node included
export function subtreeIds(tree: Tree, id: string): string[] {
  const out: string[] = [];
  const walk = (i: string) => {
    out.push(i);
    const n = node(tree, i);
    if (n.type === ELEM) {
      n.children.forEach(walk);
    }
  };
  walk(id);
  return out;
}

export const canAddElement = (tree: Tree, parentId: string): boolean =>
  node(tree, parentId).type === ELEM && childMode(tree, parentId) !== 'activities';

// the project root is the total deliverable and holds WBS elements only
export const canAddActivity = (tree: Tree, parentId: string): boolean =>
  node(tree, parentId).type === ELEM && parentId !== tree.rootId && childMode(tree, parentId) !== 'elements';

// a rough top-down estimate belongs to a planning package: a childless element that is not the project
export const canSetRough = (tree: Tree, id: string): boolean => {
  const n = node(tree, id);
  return n.type === ELEM && id !== tree.rootId && n.children.length === 0;
};

// why a node of this type cannot go to another parent, if it cannot
function typeRefusal(tree: Tree, n: WbsNode, newParentId: string): string | null {
  if (n.type === ELEM && !canAddElement(tree, newParentId)) {
    return 'A work package holds activities, so it cannot take child packages.';
  }
  if (n.type === ACT && !canAddActivity(tree, newParentId)) {
    return 'Activities go only onto work packages or planning packages.';
  }
  return null;
}

// { ok: true } or { ok: false, reason }
export function canMove(tree: Tree, id: string, newParentId: string): Verdict {
  const refuse = (reason: string): Verdict => ({ ok: false, reason });
  if (id === tree.rootId) {
    return refuse('The project root cannot be moved.');
  }
  if (node(tree, newParentId).type === ACT) {
    return refuse('Nothing can be dropped onto an activity.');
  }
  if (id === newParentId || isDescendant(tree, newParentId, id)) {
    return refuse('A node cannot move into its own subtree.');
  }
  const reason = parentOf(tree, id) === newParentId ? null : typeRefusal(tree, node(tree, id), newParentId);
  return reason ? refuse(reason) : { ok: true };
}

export const validHoursPerDay = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
  && v <= MAX_HOURS_PER_DAY;

export const isUnit = (v: unknown): v is Unit => UNITS.includes(v as Unit);

// null is "no estimate"; an object must carry a finite value of 0 or more and a known unit
export function validEffort(effort: unknown): effort is Effort | null {
  if (effort === null) {
    return true;
  }
  if (typeof effort !== 'object') {
    return false;
  }
  const { value, unit } = effort as Partial<Effort>;
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && isUnit(unit);
}

// ---- primitives used by commands and loaders ----

export function attach(tree: Tree, parentId: string | null, n: WbsNode, index?: number): void {
  tree.nodes[n.id] = n;
  if (parentId === null) {
    return;
  }
  const parent = element(tree, parentId);
  parent.children.splice(index ?? parent.children.length, 0, n.id);
  tree.parents.set(n.id, parentId);
}

// removes the node (not its descendants' records) from its parent; returns where it was
export function detach(tree: Tree, id: string): { pid: string; index: number } {
  const pid = parentOf(tree, id)!;
  const parent = element(tree, pid);
  const index = parent.children.indexOf(id);
  parent.children.splice(index, 1);
  tree.parents.delete(id);
  return { pid, index };
}

export interface Removed {
  at: { pid: string; index: number };
  records: { n: WbsNode; pid: string | null }[];
  risks: { risk: Risk; index: number }[]; // the risks of the removed nodes, with their place in the register
}

// takes a node out of the table (the key goes, not just the value)
export function dropNode(tree: Tree, id: string): void {
  Reflect.deleteProperty(tree.nodes, id);
}

export function removeSubtree(tree: Tree, id: string): Removed {
  const ids = subtreeIds(tree, id);
  const records = ids.map((i) => ({ n: node(tree, i), pid: parentOf(tree, i) }));
  const at = detach(tree, id);
  for (const i of ids) {
    dropNode(tree, i);
    tree.parents.delete(i);
  }
  const gone = new Set(ids);
  const risks = tree.risks.flatMap((risk, index) => (gone.has(risk.nodeId) ? [{ risk, index }] : []));
  tree.risks = tree.risks.filter((r) => !gone.has(r.nodeId));
  return { at, records, risks };
}

export function restoreSubtree(tree: Tree, { at, records, risks }: Removed): void {
  for (const { n, pid } of records) {
    tree.nodes[n.id] = n;
    if (pid !== null) {
      tree.parents.set(n.id, pid);
    }
  }
  element(tree, at.pid).children.splice(at.index, 0, records[0].n.id);
  for (const { risk, index } of risks) {
    tree.risks.splice(index, 0, risk); // ascending, so each goes back where it was
  }
}

export function setCollapsed(tree: Tree, id: string, collapsed: boolean): void {
  const n = node(tree, id);
  if (n.type === ELEM) {
    n.collapsed = !!collapsed;
  }
}

export function setView(tree: Tree, view: View): void {
  tree.view = view;
}
