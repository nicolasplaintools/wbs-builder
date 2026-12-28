// Reads a native file: everything in it is untrusted and checked before it is trusted. Throws FileError with a readable
// message.
import { codes } from '../../model/numbering.js';
import { cleanName, isUnit, node, validEffort, validHoursPerDay, type Effort, type Tree, type WbsNode }
  from '../../model/tree.js';
import { ACT, ELEM, PLAN, PROG } from '../../model/vocab.js';
import { fail } from './file-error.js';
import { FORMAT, VERSION } from './file-format.js';
import { parseRisks } from './risk-parser.js';
import { parseTeam } from './team-parser.js';
import { msg } from '../../i18n/index.js';

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

type ElementNode = Extract<WbsNode, { type: 'element' }>;

const RESERVED = new Set(['__proto__', 'constructor', 'prototype']);

function readJson(input: unknown): unknown {
  if (typeof input !== 'string') {
    return input;
  }
  try {
    return JSON.parse(input.replace(/^\uFEFF/, ''));
  }
  catch {
    return fail(msg.file.notJson);
  }
}

function checkVersion(version: unknown): void {
  if (version === VERSION) {
    return;
  }
  if (typeof version === 'number' && Number.isInteger(version) && version > VERSION) {
    fail(msg.file.newer(version, VERSION));
  }
  const shown = version === undefined ? msg.file.missing : JSON.stringify(version);
  fail(msg.file.badVersion(shown, VERSION));
}

// an empty tree with the file's settings; the nodes are added by the parser
function emptyTree(project: Rec, nodeCount: number): Tree {
  const { hoursPerDay, displayUnit, rootId } = project;
  if (!validHoursPerDay(hoursPerDay)) {
    fail(msg.file.hours);
  }
  if (!isUnit(displayUnit)) {
    fail(msg.file.unit);
  }
  return {
    settings: { hoursPerDay: hoursPerDay, displayUnit: displayUnit },
    nodes: {},
    rootId: typeof rootId === 'string' ? rootId : '',
    view: project['view'] === PROG ? PROG : PLAN,
    risks: [],
    team: [],
    seq: nodeCount,
    parents: new Map(),
  };
}

function parseElement(id: string, name: string, n: Rec): ElementNode {
  const children = n['children'];
  const rough = n['roughEffort'] ?? null;
  if (!Array.isArray(children) || !children.every((c) => typeof c === 'string')) {
    fail(msg.file.noChildren(id));
  }
  if (!validEffort(rough)) {
    fail(msg.file.badRough(id));
  }
  return { id, type: ELEM, name, children: [...(children)], collapsed: !!n['collapsed'], roughEffort: rough };
}

// a package holds only packages or only activities; the root holds no activities; only a planning package has a rough
// estimate
function checkMix(tree: Tree, n: ElementNode, activities: number): void {
  if (activities && activities !== n.children.length) {
    fail(msg.file.mixed(n.name));
  }
  if (activities && n.id === tree.rootId) {
    fail(msg.file.rootActivities);
  }
  if (n.roughEffort && (n.children.length || n.id === tree.rootId)) {
    fail(msg.file.notPlanning(n.name));
  }
}

// checks that this is a file of this version, with a project and a node list
function readFile(input: unknown): { project: Rec; nodes: unknown[]; risks: unknown; team: unknown } {
  const data = readJson(input);
  if (!isRec(data) || data['format'] !== FORMAT) {
    fail(msg.file.notWbs);
  }
  checkVersion(data['version']);
  const { project, nodes, risks, team } = data;
  if (!isRec(project) || !Array.isArray(nodes)) {
    fail(msg.file.noProject);
  }
  return { project, nodes: nodes as unknown[], risks, team };
}

export class FileParser {
  private readonly tree: Tree;
  private readonly list: unknown[];
  private readonly risks: unknown;
  private readonly dropped: string[] = []; // nodes whose invalid progress values were ignored

  constructor(input: unknown) {
    const { project, nodes, risks, team } = readFile(input);
    this.list = nodes;
    this.risks = risks;
    this.tree = emptyTree(project, nodes.length);
    this.tree.team = parseTeam(team);
  }

  // the tree, plus warnings for what was dropped on the way in (invalid progress values)
  parse(): { tree: Tree; warnings: string[] } {
    const { tree } = this;
    for (const raw of this.list) {
      this.parseNode(raw);
    }
    if (tree.nodes[tree.rootId]?.type !== ELEM) {
      fail(msg.file.noRoot);
    }
    this.linkTree();
    this.tree.risks = parseRisks(this.tree, this.risks);
    return { tree, warnings: this.warnings() };
  }

  private warnings(): string[] {
    if (!this.dropped.length) {
      return [];
    }
    const code = codes(this.tree);
    return [msg.file.ignoredProgress(this.dropped.map((id) => code.get(id) ?? id))];
  }

  private parseNode(raw: unknown): void {
    if (!isRec(raw) || typeof raw['id'] !== 'string' || !raw['id']) {
      fail(msg.file.nodeNoId);
    }
    const id = raw['id'];
    this.checkId(id);
    const typed = raw['name'];
    if (typeof typed !== 'string' || !cleanName(typed)) {
      fail(msg.file.nodeNoName(id));
    }
    const name = cleanName(typed); // names are cut at NAME_MAX characters, like typed ones
    const made = this.nodeOfType(id, name, raw);
    const responsible = this.responsibleOf(id, raw['responsible']);
    this.tree.nodes[id] = responsible ? { ...made, responsible } : made;
  }

  // the id of a team member of the file, or undefined when nobody is responsible
  private responsibleOf(id: string, raw: unknown): string | undefined {
    if (raw === undefined || raw === null) {
      return undefined;
    }
    if (typeof raw !== 'string' || !this.tree.team.some((m) => m.id === raw)) {
      return fail(msg.file.unknownResponsible(id));
    }
    return raw;
  }

  private checkId(id: string): void {
    if (RESERVED.has(id)) {
      fail(msg.file.badId(id));
    }
    if (this.tree.nodes[id]) {
      fail(msg.file.duplicateNode(id));
    }
  }

  private nodeOfType(id: string, name: string, raw: Rec): WbsNode {
    if (raw['type'] === ELEM) {
      return parseElement(id, name, raw);
    }
    if (raw['type'] === ACT) {
      return this.parseActivity(id, name, raw);
    }
    return fail(msg.file.unknownType(id));
  }

  private parseActivity(id: string, name: string, n: Rec): WbsNode {
    const effort = n['effort'] ?? null;
    if (!validEffort(effort)) {
      fail(msg.file.badEffort(id));
    }
    return { id, type: ACT, name, effort: effort, ...this.progressOf(n, id) };
  }

  // progress values of an activity: a missing one is null, an invalid one is dropped and its node id noted
  private progressOf(n: Rec, id: string): { actual?: Effort; remaining?: Effort } {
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
      this.dropped.push(id);
    }
    return out;
  }

  // parents, cycles, orphans, mixing rule
  private linkTree(): void {
    const seen = new Set<string>();
    this.walk(this.tree.rootId, seen);
    if (seen.size !== this.list.length) {
      fail(msg.file.orphans);
    }
  }

  private walk(id: string, seen: Set<string>): void {
    if (seen.has(id)) {
      fail(msg.file.repeated(id));
    }
    seen.add(id);
    const n = node(this.tree, id);
    if (n.type === ELEM) {
      checkMix(this.tree, n, this.linkChildren(n, seen));
    }
  }

  // records each child's parent and walks it; -> how many of the children are activities
  private linkChildren(n: ElementNode, seen: Set<string>): number {
    const { tree } = this;
    let activities = 0;
    for (const c of n.children) {
      const child = tree.nodes[c];
      if (!child) {
        fail(msg.file.missingChild(n.id, c));
      }
      tree.parents.set(c, n.id);
      if (child.type === ACT) {
        activities++;
      }
      this.walk(c, seen);
    }
    return activities;
  }
}
