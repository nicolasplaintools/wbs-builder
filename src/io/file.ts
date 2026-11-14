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
        if (!n.actual) {
          delete n.actual;
        }
        if (!n.remaining) {
          delete n.remaining;
        }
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
    if (v === null) {
      continue;
    }
    if (validEffort(v)) {
      out[key] = v;
    }
    else {
      bad = true;
    }
  }
  if (bad) {
    dropped.push(id);
  }
  return out;
}

type ElementNode = Extract<WbsNode, { type: 'element' }>;

function parseElement(id: string, name: string, n: Rec): ElementNode {
  const children = n['children'];
  const rough = n['roughEffort'] ?? null;
  if (!Array.isArray(children) || !children.every((c) => typeof c === 'string')) {
    fail(`Package ${id} has no children list.`);
  }
  if (!validEffort(rough)) {
    fail(`Package ${id} has an invalid rough estimate.`);
  }
  return { id, type: 'element', name, children: [...(children as string[])], collapsed: !!n['collapsed'],
    roughEffort: rough as Effort | null };
}

function parseActivity(id: string, name: string, n: Rec, dropped: string[]): WbsNode {
  const effort = n['effort'] ?? null;
  if (!validEffort(effort)) {
    fail(`Activity ${id} has an invalid effort.`);
  }
  return { id, type: 'activity', name, effort: effort as Effort | null, ...progressOf(n, id, dropped) };
}

function parseNode(tree: Tree, raw: unknown, dropped: string[]): void {
  if (!isRec(raw) || typeof raw['id'] !== 'string' || !raw['id']) {
    fail('A node has no id.');
  }
  const n = raw as Rec;
  const id = n['id'] as string;
  if (RESERVED.has(id)) {
    fail(`The node id ${id} is not allowed.`);
  }
  if (tree.nodes[id]) {
    fail(`Duplicate node id ${id}.`);
  }
  const typed = n['name'];
  if (typeof typed !== 'string' || !cleanName(typed)) {
    fail(`Node ${id} has no name.`);
  }
  const name = cleanName(typed as string); // names are cut at NAME_MAX characters, like typed ones
  if (n['type'] === 'element') {
    tree.nodes[id] = parseElement(id, name, n);
  }
  else if (n['type'] === 'activity') {
    tree.nodes[id] = parseActivity(id, name, n, dropped);
  }
  else {
    fail(`Node ${id} has an unknown type.`);
  }
}

// text or object -> tree; throws FileError with a readable message
export const parseFile = (input: unknown): Tree => parseFileChecked(input).tree;

function readJson(input: unknown): unknown {
  if (typeof input !== 'string') {
    return input;
  }
  try {
    return JSON.parse(input.replace(/^\uFEFF/, ''));
  }
  catch {
    return fail('This is not a WBS file: it is not valid JSON.');
  }
}

function checkVersion(version: unknown): void {
  if (version === VERSION) {
    return;
  }
  if (typeof version === 'number' && Number.isInteger(version) && version > VERSION) {
    fail(`This file was made with a newer version (${version}); this app reads version ${VERSION}.`);
  }
  fail(`Invalid file version ${JSON.stringify(version) ?? 'missing'}; this app reads version ${VERSION}.`);
}

// an empty tree with the file's settings; the nodes are added by the caller
function emptyTree(project: Rec, nodeCount: number): Tree {
  const { hoursPerDay, displayUnit, rootId } = project;
  if (!validHoursPerDay(hoursPerDay)) {
    fail('Invalid hours per day.');
  }
  if (!isUnit(displayUnit)) {
    fail('Invalid display unit.');
  }
  return {
    settings: { hoursPerDay: hoursPerDay as number, displayUnit: displayUnit as Unit },
    nodes: {},
    rootId: typeof rootId === 'string' ? rootId : '',
    view: project['view'] === 'progress' ? 'progress' : 'plan',
    seq: nodeCount,
    parents: new Map(),
  };
}

// a package holds only packages or only activities; the root holds no activities; only a planning package has a rough
// estimate
function checkMix(tree: Tree, n: ElementNode, activities: number): void {
  if (activities && activities !== n.children.length) {
    fail(`"${n.name}" mixes child packages and activities.`);
  }
  if (activities && n.id === tree.rootId) {
    fail('The project root cannot hold activities.');
  }
  if (n.roughEffort && (n.children.length || n.id === tree.rootId)) {
    fail(`"${n.name}" has a rough estimate but is not a planning package.`);
  }
}

// parents, cycles, orphans, mixing rule
function linkTree(tree: Tree, nodeCount: number): void {
  const seen = new Set<string>();
  const walk = (id: string): void => {
    if (seen.has(id)) {
      fail(`Node ${id} appears more than once in the tree.`);
    }
    seen.add(id);
    const n = tree.nodes[id];
    if (n.type !== 'element') {
      return;
    }
    let activities = 0;
    for (const c of n.children) {
      const child = tree.nodes[c];
      if (!child) {
        fail(`Node ${id} lists a missing child ${c}.`);
      }
      tree.parents.set(c, id);
      if (child?.type === 'activity') {
        activities++;
      }
      walk(c);
    }
    checkMix(tree, n, activities);
  };
  walk(tree.rootId);
  if (seen.size !== nodeCount) {
    fail('The file contains nodes that are not part of the tree.');
  }
}

// the same, plus warnings for what was dropped on the way in (invalid progress values)
export function parseFileChecked(input: unknown): { tree: Tree; warnings: string[] } {
  const data = readJson(input);
  if (!isRec(data) || data['format'] !== FORMAT) {
    fail('This is not a WBS file.');
  }
  const file = data as Rec;
  checkVersion(file['version']);
  const { project, nodes } = file;
  if (!isRec(project) || !Array.isArray(nodes)) {
    fail('The file is missing its project or nodes.');
  }
  const list = nodes as unknown[];
  const tree = emptyTree(project as Rec, list.length);
  const dropped: string[] = [];
  for (const raw of list) {
    parseNode(tree, raw, dropped);
  }
  if (tree.nodes[tree.rootId]?.type !== 'element') {
    fail('The project root is missing.');
  }
  linkTree(tree, list.length);
  const warnings: string[] = [];
  if (dropped.length) {
    const code = codes(tree);
    warnings.push(`Ignored invalid progress values on ${dropped.map((id) => code.get(id) ?? id).join(', ')}.`);
  }
  return { tree, warnings };
}
