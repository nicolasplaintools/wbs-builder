// High-level editing operations used by the UI: each is one undo step.
import {
  addActivity, addElement, composite, move, remove, rename, setEffort, setRough, type Command, type History,
} from './commands.js';
import { progressOf } from '../calc/progress.js';
import { setProgress } from './progress-commands.js';
import { rollup } from '../calc/rollup.js';
import { ModelError, canSetRough, cleanName, element, node, parentOf, setCollapsed, subtreeIds, type Effort,
  type Tree, type WbsNode } from '../tree.js';
import { ACT, ELEM } from '../vocab.js';

export const NEW_ELEMENT_NAME = 'New element';
export const NEW_ACTIVITY_NAME = 'New activity';

// adding below a collapsed node opens it so the new node is visible
export function addChildElement(history: History, parentId: string): string {
  const id = history.execute(addElement(parentId, NEW_ELEMENT_NAME)).id!; // a refused add leaves the view as it was
  setCollapsed(history.tree, parentId, false);
  return id;
}

export function addChildActivity(history: History, parentId: string): string {
  const id = history.execute(addActivity(parentId, NEW_ACTIVITY_NAME)).id!;
  setCollapsed(history.tree, parentId, false);
  return id;
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export interface NodeFields {
  name?: string;
  effort?: Effort | null; // activities only
  rough?: Effort | null; // planning packages only: the rest take their effort from below
  actual?: Effort | null; // activities only
  remaining?: Effort | null; // activities only; null = derived from the plan
}

type Activity = Extract<WbsNode, { type: 'activity' }>;

// the progress command for the recorded values that actually differ, if any
function progressEdit(n: Activity, { actual, remaining }: NodeFields): Command | null {
  const patch: { actual?: Effort | null; remaining?: Effort | null } = {};
  if (actual !== undefined && !same(actual, n.actual)) {
    patch.actual = actual;
  }
  if (remaining !== undefined && !same(remaining, n.remaining)) {
    patch.remaining = remaining;
  }
  return Object.keys(patch).length ? setProgress(n.id, patch) : null;
}

function renameEdit(n: WbsNode, name: string | undefined): Command | null {
  const trimmed = typeof name === 'string' ? cleanName(name) : '';
  return trimmed && trimmed !== n.name ? rename(n.id, trimmed) : null;
}

function effortEdit(n: WbsNode, effort: Effort | null | undefined): Command | null {
  return effort !== undefined && n.type === ACT && !same(effort, n.effort) ? setEffort(n.id, effort) : null;
}

function roughEdit(t: Tree, n: WbsNode, rough: Effort | null | undefined): Command | null {
  if (rough === undefined || !canSetRough(t, n.id)) {
    return null;
  }
  return same(rough, n.type === ELEM ? n.roughEffort : undefined) ? null : setRough(n.id, rough);
}

function editCommands(t: Tree, n: WbsNode, fields: NodeFields): Command[] {
  return [
    renameEdit(n, fields.name),
    effortEdit(n, fields.effort),
    roughEdit(t, n, fields.rough),
    n.type === ACT ? progressEdit(n, fields) : null,
  ].filter((c): c is Command => c !== null);
}

// undefined = leave alone, effort / rough / actual / remaining null = clear. An empty name is ignored (the old name
// stays). One undo step. Returns true if anything changed.
export function editNode(history: History, id: string, fields: NodeFields = {}): boolean {
  const cmds = editCommands(history.tree, node(history.tree, id), fields);
  if (!cmds.length) {
    return false;
  }
  history.execute(cmds.length === 1 ? cmds[0] : composite('Edit', cmds));
  return true;
}

// what a delete takes with it: node count (the node included), total effort in hours, and the hours of recorded work
export function subtreeSummary(tree: Tree, id: string): { nodes: number; hours: number; recorded: number } {
  return { nodes: subtreeIds(tree, id).length, hours: rollup(tree).get(id)!.hours,
    recorded: progressOf(tree).get(id)!.actual };
}

// returns the id to select afterwards: the next sibling, else the previous one, else the parent
export function deleteNode(history: History, id: string): string {
  const parent = parentOf(history.tree, id)!;
  const siblings = element(history.tree, parent).children;
  const i = siblings.indexOf(id);
  const neighbours: (string | undefined)[] = [siblings[i + 1], siblings[i - 1]];
  const after = neighbours.find((s) => s !== undefined) ?? parent;
  history.execute(remove(id));
  return after;
}

// move among siblings by delta (-1 earlier, +1 later); false at the ends
export function reorder(history: History, id: string, delta: number): boolean {
  const parent = parentOf(history.tree, id);
  if (!parent) {
    return false;
  }
  const siblings = element(history.tree, parent).children;
  const to = siblings.indexOf(id) + delta;
  if (to < 0 || to >= siblings.length) {
    return false;
  }
  history.execute(move(id, parent, to));
  return true;
}

// paste a cut node as the last child of target; throws ModelError if the move is refused
export function pasteAsChild(history: History, id: string, targetId: string): void {
  const siblings = node(history.tree, targetId).children ?? [];
  const index = siblings.filter((c) => c !== id).length;
  history.execute(move(id, targetId, index));
}

export { ModelError };
