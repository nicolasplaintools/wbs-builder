// Native .wbs.json format: {"format":"wbs","version":1,"project":{...settings},"nodes":[...]}
import { ModelError, cleanName, isUnit, subtreeIds, validEffort, validHoursPerDay, type Tree,
  type Effort, type Unit, type WbsNode } from '../model/tree.js';

export interface WbsFile {
  format: string;
  version: number;
  project: { rootId: string; hoursPerDay: number; displayUnit: string };
  nodes: WbsNode[];
}

export const FORMAT = 'wbs';
export const VERSION = 1;

export class FileError extends ModelError {}

export function serialize(tree: Tree): WbsFile {
  return {
    format: FORMAT,
    version: VERSION,
    project: { rootId: tree.rootId, ...tree.settings },
    nodes: subtreeIds(tree, tree.rootId).map((id) => structuredClone(tree.nodes[id])),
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

function parseNode(tree: Tree, raw: unknown): void {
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
    tree.nodes[id] = { id, type: 'activity', name, effort: effort as Effort | null };
  } else {
    fail(`Node ${id} has an unknown type.`);
  }
}

// text or object -> tree; throws FileError with a readable message
export function parseFile(input: unknown): Tree {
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
    view: 'plan',
    seq: list.length,
    parents: new Map(),
  };
  for (const raw of list) parseNode(tree, raw);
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
  return tree;
}
