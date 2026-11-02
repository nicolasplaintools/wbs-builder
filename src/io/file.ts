// Native .wbs.json format: {"format":"wbs","version":1,"project":{...settings},"nodes":[...]}
// Progress is optional: an activity may carry "actual" and "remaining", the project a "view"; plan-only files stay as
// they were.
import { codes } from '../model/numbering.js';
import { ModelError, cleanName, isUnit, subtreeIds, validEffort, validHoursPerDay, type Tree,
  type Effort, type Unit, type View, type WbsNode } from '../model/tree.js';

export interface WbsFile {
  format: string;
  version: number;
  project: { rootId: string; hoursPerDay: number; displayUnit: string; view?: View };
  nodes: WbsNode[];
}

export const FORMAT = 'wbs';
export const VERSION = 1;

export class FileError extends ModelError {}

export function serialize(tree: Tree): WbsFile {
  return {
    format: FORMAT,
    version: VERSION,
    project: { rootId: tree.rootId, ...tree.settings, ...(tree.view === 'progress' ? { view: tree.view } : {}) },
    nodes: subtreeIds(tree, tree.rootId).map((id) => {
      const n = structuredClone(tree.nodes[id]);
      if (n.type === 'activity') { // progress is written only when recorded
        if (!n.actual) delete n.actual;
        if (!n.remaining) delete n.remaining;
      }
      return n;
    }),
  };
}

export const toJson = (tree: Tree): string => JSON.stringify(serialize(tree), null, 2);

const RESERVED = new Set(['__proto__', 'constructor', 'prototype']);

const fail = (msg: string): never => {
  throw new FileError(msg);
};

// a file read from disk is untrusted: everything below is checked before it is trusted
type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

// progress values of an activity: a missing one is null, an invalid one is dropped and its node id noted
function progressOf(n: Rec, id: string, dropped: string[]): { actual?: Effort; remaining?: Effort } {
  const out: { actual?: Effort; remaining?: Effort } = {};
  let bad = false;
  for (const key of ['actual', 'remaining'] as const) {
    const v = n[key] ?? null;
    if (v === null) continue;
    if (validEffort(v)) out[key] = v;
    else bad = true;
  }
  if (bad) dropped.push(id);
  return out;
}

function parseNode(tree: Tree, raw: unknown, dropped: string[]): void {
  if (!isRec(raw) || typeof raw['id'] !== 'string' || !raw['id']) fail('A node has no id.');
  const n = raw as Rec;
  const id = n['id'] as string;
  if (RESERVED.has(id)) fail(`The node id ${id} is not allowed.`);
  if (tree.nodes[id]) fail(`Duplicate node id ${id}.`);
  const typed = n['name'];
  if (typeof typed !== 'string' || !cleanName(typed)) fail(`Node ${id} has no name.`);
  const name = cleanName(typed as string); // names are cut at NAME_MAX characters, like typed ones
  const children = n['children'];
  const effort = n['effort'] ?? null;
  const rough = n['roughEffort'] ?? null;
  if (n['type'] === 'element') {
    if (!Array.isArray(children) || !children.every((c) => typeof c === 'string')) {
      fail(`Package ${id} has no children list.`);
    }
    if (!validEffort(rough)) fail(`Package ${id} has an invalid rough estimate.`);
    tree.nodes[id] = { id, type: 'element', name, children: [...(children as string[])], collapsed: !!n['collapsed'],
      roughEffort: rough as Effort | null };
  } else if (n['type'] === 'activity') {
    if (!validEffort(effort)) fail(`Activity ${id} has an invalid effort.`);
    tree.nodes[id] = { id, type: 'activity', name, effort: effort as Effort | null, ...progressOf(n, id, dropped) };
  } else {
    fail(`Node ${id} has an unknown type.`);
  }
}

// text or object -> tree; throws FileError with a readable message
export const parseFile = (input: unknown): Tree => parseFileChecked(input).tree;

// the same, plus warnings for what was dropped on the way in (invalid progress values)
export function parseFileChecked(input: unknown): { tree: Tree; warnings: string[] } {
  let data: unknown = input;
  if (typeof input === 'string') {
    try {
      data = JSON.parse(input.replace(/^\uFEFF/, ''));
    } catch {
      fail('This is not a WBS file: it is not valid JSON.');
    }
  }
  if (!isRec(data) || data['format'] !== FORMAT) fail('This is not a WBS file.');
  const file = data as Rec;
  const version = file['version'];
  if (version !== VERSION) {
    if (typeof version === 'number' && Number.isInteger(version) && version > VERSION) {
      fail(`This file was made with a newer version (${version}); this app reads version ${VERSION}.`);
    }
    fail(`Invalid file version ${JSON.stringify(version) ?? 'missing'}; this app reads version ${VERSION}.`);
  }
  const { project, nodes } = file;
  if (!isRec(project) || !Array.isArray(nodes)) fail('The file is missing its project or nodes.');
  const { hoursPerDay, displayUnit, rootId } = project as Rec;
  if (!validHoursPerDay(hoursPerDay)) fail('Invalid hours per day.');
  if (!isUnit(displayUnit)) fail('Invalid display unit.');
  const list = nodes as unknown[];

  const tree: Tree = {
    settings: { hoursPerDay: hoursPerDay as number, displayUnit: displayUnit as Unit },
    nodes: {},
    rootId: typeof rootId === 'string' ? rootId : '',
    view: (project as Rec)['view'] === 'progress' ? 'progress' : 'plan',
    seq: list.length,
    parents: new Map(),
  };
  const dropped: string[] = [];
  for (const raw of list) parseNode(tree, raw, dropped);
  if (tree.nodes[tree.rootId]?.type !== 'element') fail('The project root is missing.');

  // parents, cycles, orphans, mixing rule
  const seen = new Set<string>();
  const walk = (id: string): void => {
    if (seen.has(id)) fail(`Node ${id} appears more than once in the tree.`);
    seen.add(id);
    const n = tree.nodes[id];
    if (n.type !== 'element') return;
    let acts = 0;
    for (const c of n.children) {
      const child = tree.nodes[c];
      if (!child) fail(`Node ${id} lists a missing child ${c}.`);
      tree.parents.set(c, id);
      if (child?.type === 'activity') acts++;
      walk(c);
    }
    if (acts && acts !== n.children.length) fail(`"${n.name}" mixes child packages and activities.`);
    if (acts && id === tree.rootId) fail('The project root cannot hold activities.');
    if (n.roughEffort && (n.children.length || id === tree.rootId)) {
      fail(`"${n.name}" has a rough estimate but is not a planning package.`);
    }
  };
  walk(tree.rootId);
  if (seen.size !== list.length) fail('The file contains nodes that are not part of the tree.');
  const warnings: string[] = [];
  if (dropped.length) {
    const code = codes(tree);
    warnings.push(`Ignored invalid progress values on ${dropped.map((id) => code.get(id) ?? id).join(', ')}.`);
  }
  return { tree, warnings };
}
