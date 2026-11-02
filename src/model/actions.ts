// High-level editing operations used by the UI: each is one undo step.
import {
  addActivity, addElement, composite, move, remove, rename, setEffort, setRough, type Command, type History,
} from './commands.js';
import { progressOf } from './progress.js';
import { setProgress } from './progress-commands.js';
import { rollup } from './rollup.js';
import { ModelError, canSetRough, cleanName, element, node, parentOf, setCollapsed, subtreeIds, type Effort,
  type Tree } from './tree.js';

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

// undefined = leave alone, effort / rough / actual / remaining null = clear. An empty name is ignored (the old name
// stays). One undo step. Returns true if anything changed.
export function editNode(history: History, id: string,
  { name, effort, rough, actual, remaining }: NodeFields = {}): boolean {
  const t = history.tree;
  const n = node(t, id);
  const cmds: Command[] = [];
  const trimmed = typeof name === 'string' ? cleanName(name) : '';
  if (trimmed && trimmed !== n.name) cmds.push(rename(id, trimmed));
  if (effort !== undefined && n.type === 'activity' && !same(effort, n.effort)) cmds.push(setEffort(id, effort));
  if (rough !== undefined && canSetRough(t, id)
    && !same(rough, (n as { roughEffort?: Effort | null }).roughEffort)) cmds.push(setRough(id, rough));
  if (n.type === 'activity') {
    const patch: { actual?: Effort | null; remaining?: Effort | null } = {};
    if (actual !== undefined && !same(actual, n.actual)) patch.actual = actual;
    if (remaining !== undefined && !same(remaining, n.remaining)) patch.remaining = remaining;
    if (Object.keys(patch).length) cmds.push(setProgress(id, patch));
  }
  if (!cmds.length) return false;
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
  const after = siblings[i + 1] ?? siblings[i - 1] ?? parent;
  history.execute(remove(id));
  return after;
}

// move among siblings by delta (-1 earlier, +1 later); false at the ends
export function reorder(history: History, id: string, delta: number): boolean {
  const parent = parentOf(history.tree, id);
  if (!parent) return false;
  const siblings = element(history.tree, parent).children;
  const to = siblings.indexOf(id) + delta;
  if (to < 0 || to >= siblings.length) return false;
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
