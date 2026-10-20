// Native .wbs.json format: {"format":"wbs","version":1,"project":{...settings},"nodes":[...]}
import { ModelError, UNITS, cleanName, subtreeIds, validEffort, validHoursPerDay, type Tree, type WbsNode } from '../model/tree.js';

// a file read from disk is untrusted: its shape is checked by hand below, so the parsed JSON is loosely typed
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

export interface WbsFile { format: string; version: number; project: { rootId: string; hoursPerDay: number; displayUnit: string }; nodes: WbsNode[] }

export const FORMAT = 'wbs';
export const VERSION = 1;

export class FileError extends ModelError {}

export function serialize(tree: Tree): WbsFile {
  return {
    format: FORMAT,
    version: VERSION,
    project: { rootId: tree.rootId, ...tree.settings },
    nodes: subtreeIds(tree, tree.rootId).map((id) => structuredClone(tree.nodes[id]!)),
  };
}

export const toJson = (tree: Tree): string => JSON.stringify(serialize(tree), null, 2);

const RESERVED = new Set(['__proto__', 'constructor', 'prototype']);

const fail = (msg: string): never => {
  throw new FileError(msg);
};

// text or object -> tree; throws FileError with a readable message
export function parseFile(input: unknown): Tree {
  let data: Json = input;
  if (typeof input === 'string') {
    try {
      data = JSON.parse(input.replace(/^\uFEFF/, ''));
    } catch {
      fail('This is not a WBS file: it is not valid JSON.');
    }
  }
  if (!data || data.format !== FORMAT) fail('This is not a WBS file.');
  if (data.version !== VERSION) {
    if (Number.isInteger(data.version) && data.version > VERSION) fail(`This file was made with a newer version (${data.version}); this app reads version ${VERSION}.`);
    fail(`Invalid file version ${JSON.stringify(data.version) ?? 'missing'}; this app reads version ${VERSION}.`);
  }
  const { project, nodes } = data;
  if (!project || !Array.isArray(nodes)) fail('The file is missing its project or nodes.');
  const { hoursPerDay, displayUnit, rootId } = project;
  if (!validHoursPerDay(hoursPerDay)) fail('Invalid hours per day.');
  if (!UNITS.includes(displayUnit)) fail('Invalid display unit.');

  const tree: Tree = { settings: { hoursPerDay, displayUnit }, nodes: {}, rootId, seq: nodes.length, parents: new Map() };
  for (let n of nodes) {
    if (!n || typeof n.id !== 'string' || !n.id) fail('A node has no id.');
    if (RESERVED.has(n.id)) fail(`The node id ${n.id} is not allowed.`);
    if (tree.nodes[n.id]) fail(`Duplicate node id ${n.id}.`);
    if (typeof n.name !== 'string' || !cleanName(n.name)) fail(`Node ${n.id} has no name.`);
    n = { ...n, name: cleanName(n.name) }; // names are cut at NAME_MAX characters, like typed ones
    if (n.type === 'element') {
      if (!Array.isArray(n.children)) fail(`Package ${n.id} has no children list.`);
      if (!validEffort(n.roughEffort ?? null)) fail(`Package ${n.id} has an invalid rough estimate.`);
      tree.nodes[n.id] = { id: n.id, type: 'element', name: n.name, children: [...n.children], collapsed: !!n.collapsed, roughEffort: n.roughEffort ?? null };
    } else if (n.type === 'activity') {
      if (!validEffort(n.effort ?? null)) fail(`Activity ${n.id} has an invalid effort.`);
      tree.nodes[n.id] = { id: n.id, type: 'activity', name: n.name, effort: n.effort ?? null };
    } else {
      fail(`Node ${n.id} has an unknown type.`);
    }
  }
  if (tree.nodes[rootId]?.type !== 'element') fail('The project root is missing.');

  // parents, cycles, orphans, mixing rule
  const seen = new Set();
  const walk = (id: string): void => {
    if (seen.has(id)) fail(`Node ${id} appears more than once in the tree.`);
    seen.add(id);
    const n = tree.nodes[id]!;
    if (n.type !== 'element') return;
    let acts = 0;
    for (const c of n.children) {
      const child = tree.nodes[c];
      if (!child) fail(`Node ${id} lists a missing child ${c}.`);
      tree.parents.set(c, id);
      if (child.type === 'activity') acts++;
      walk(c);
    }
    if (acts && acts !== n.children.length) fail(`"${n.name}" mixes child packages and activities.`);
    if (acts && id === rootId) fail('The project root cannot hold activities.');
    if (n.roughEffort && (n.children.length || id === rootId)) fail(`"${n.name}" has a rough estimate but is not a planning package.`);
  };
  walk(rootId);
  if (seen.size !== nodes.length) fail('The file contains nodes that are not part of the tree.');
  return tree;
}

