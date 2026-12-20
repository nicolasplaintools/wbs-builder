// Native .wbs.json format:
// {"format":"wbs","version":1,"project":{...settings},"nodes":[...],"risks":[...],"team":[...]}
// Risks and the team are optional (left out when there are none); a node may name its "responsible" member and a
// risk its "owner". Progress is optional too: an activity may carry "actual" and "remaining", the project a "view".
import { node, subtreeIds, type Risk, type Tree, type WbsNode } from '../../model/tree.js';
import { ACT, PROG } from '../../model/vocab.js';
import { FORMAT, VERSION, type WbsFile } from './file-format.js';
import { FileParser } from './file-parser.js';

export { FileError } from './file-error.js';
export { FORMAT, VERSION, type WbsFile } from './file-format.js';

// a copy of the node as the file holds it: progress is written only when recorded
function fileNode(tree: Tree, id: string): WbsNode {
  const n = structuredClone(node(tree, id));
  if (n.type === ACT) {
    if (!n.actual) {
      delete n.actual;
    }
    if (!n.remaining) {
      delete n.remaining;
    }
  }
  return n;
}

// a risk without an owner has no "owner" key, as a node without a responsible has no "responsible" key
function fileRisk(r: Risk): Risk {
  const copy = structuredClone(r);
  if (!copy.owner) {
    delete (copy as { owner?: string }).owner;
  }
  return copy;
}

export function serialize(tree: Tree): WbsFile {
  return {
    format: FORMAT,
    version: VERSION,
    project: { rootId: tree.rootId, ...tree.settings, ...(tree.view === PROG ? { view: tree.view } : {}) },
    nodes: subtreeIds(tree, tree.rootId).map((id) => fileNode(tree, id)),
    ...(tree.risks.length ? { risks: tree.risks.map(fileRisk) } : {}),
    ...(tree.team.length ? { team: structuredClone(tree.team) } : {}),
  };
}

export const toJson = (tree: Tree): string => JSON.stringify(serialize(tree), null, 2);

// text or object -> tree; throws FileError with a readable message
export const parseFile = (input: unknown): Tree => parseFileChecked(input).tree;

// the same, plus warnings for what was dropped on the way in (invalid progress values)
export const parseFileChecked = (input: unknown): { tree: Tree; warnings: string[] } =>
  new FileParser(input).parse();
