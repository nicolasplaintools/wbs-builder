// Indented text outline: one node per line, indentation = depth (tab or 2 spaces per level),
// a leading "- " marks an activity and takes effort, "| 3 person-days" or "| 12 person-hours"; the same on a package
// line
// is its rough estimate, allowed only on a planning package (one that ends up with no children).
import { attach, childMode, cleanName, element, makeActivity, makeElement, node, type Effort, type Settings, type Tree,
  type Unit } from '../../model/tree.js';
import { ACT, PD, PLAN } from '../../model/vocab.js';
import { msg } from '../../i18n/index.js';

// the words for the two units, in every language of the interface
const UNIT_OF: Record<string, Unit> = {
  ph: 'ph', pd: 'pd', 'person-hour': 'ph', 'person-hours': 'ph', 'person-day': 'pd', 'person-days': 'pd',
  人時: 'ph', 人日: 'pd',
  hp: 'ph', dp: 'pd', 'hora-persona': 'ph', 'horas-persona': 'ph', 'día-persona': 'pd', 'días-persona': 'pd',
  'dia-persona': 'pd', 'dias-persona': 'pd', // the accent left out
  'pessoa-hora': 'ph', 'pessoas-hora': 'ph', 'pessoa-dia': 'pd', 'pessoas-dia': 'pd',
};
const EFFORT = new RegExp(`^(\\d+(?:[.,]\\d+)?)\\s*(${Object.keys(UNIT_OF).join('|')})$`, 'i');
const LONG: Record<Unit, string> = { ph: 'person-hours', pd: 'person-days' };

// -> { tree, errors: [{ line, message }] }; tree is null when there are errors
export interface OutlineError { line: number; message: string }

interface Item { isActivity: boolean; effort: Effort | null; name: string }
type Stack = { id: string; line: number }[]; // stack[depth] = { id, line }

type Failed = { error: string };
// where a line below the root goes
interface Spot { parentId: string; parentName: string; depth: number; line: number }

// the depth of an indentation, or the message that says why it is wrong
function depthOf(indent: string): { depth: number } | Failed {
  if (indent.includes('\t') && indent.includes(' ')) {
    return { error: msg.outline.mixedIndent };
  }
  if (indent.includes('\t')) {
    return { depth: indent.length };
  }
  return indent.length % 2 ? { error: msg.outline.oddIndent }
    : { depth: indent.length / 2 };
}

// the effort after the last "|", when there is one, and the text before it
function splitEffort(body: string): { effort: Effort | null; rest: string } | Failed {
  const bar = body.lastIndexOf('|');
  if (bar < 0) {
    return { effort: null, rest: body };
  }
  const m = EFFORT.exec(body.slice(bar + 1).normalize('NFKC').trim()); // full-width digits too
  if (!m) {
    return { error: msg.outline.effortFormat };
  }
  const value = Number(m[1].replace(',', '.')); // a decimal comma is as good as a point
  return { effort: { value, unit: UNIT_OF[m[2].toLowerCase()] }, rest: body.slice(0, bar) };
}

// the kind, effort and name on a line (after its indentation), or the message that says why it is wrong
function itemOf(text: string): Item | Failed {
  const body = text.trimEnd();
  const isActivity = body === '-' || body.startsWith('- ');
  const split = splitEffort(isActivity ? body.slice(1) : body);
  if ('error' in split) {
    return split;
  }
  const name = cleanName(split.rest);
  return name ? { isActivity, effort: split.effort, name } : { error: msg.outline.emptyName };
}

class OutlineParser {
  readonly errors: OutlineError[] = [];
  readonly tree: Tree;
  private readonly stack: Stack = [];
  private readonly roughLine = new Map<string, number>(); // package id -> line that gave it a rough estimate

  constructor({ hoursPerDay = 8, displayUnit = PD }: Partial<Settings>) {
    this.tree = { settings: { hoursPerDay, displayUnit }, nodes: {}, rootId: '', view: PLAN, risks: [], team: [],
      seq: 0, parents: new Map() };
  }

  parse(text: string): void {
    this.parseLines(text);
    this.checkRoughEstimates();
    if (this.tree.rootId === '' && !this.errors.length) {
      this.errors.push({ line: 1, message: msg.outline.empty });
    }
    this.errors.sort((a, b) => a.line - b.line);
  }

  private parseLines(text: string): void {
    text.split(/\r\n|\r|\n/).forEach((raw, i) => {
      const message = this.parseLine(raw, i + 1);
      if (message) {
        this.errors.push({ line: i + 1, message });
      }
    });
  }

  // known only at the end: a package that took a rough estimate must have stayed empty
  private checkRoughEstimates(): void {
    for (const [id, line] of this.roughLine) {
      if (element(this.tree, id).children.length) {
        this.errors.push({ line, message: msg.outline.roughWithChildren });
      }
    }
  }

  // -> the message when the line is wrong
  private parseLine(raw: string, line: number): string | undefined {
    if (!raw.trim()) {
      return undefined;
    }
    const indent = /^[ \t]*/.exec(raw)![0];
    const at = depthOf(indent);
    if ('error' in at) {
      return at.error;
    }
    const item = itemOf(raw.slice(indent.length));
    if ('error' in item) {
      return item.error;
    }
    const { depth } = at;
    return this.tree.rootId === '' ? this.addRoot(item, depth, line) : this.addBelow(item, depth, line);
  }

  private addRoot({ isActivity, effort, name }: Item, depth: number, line: number): string | undefined {
    if (depth !== 0 || isActivity) {
      return msg.outline.firstLine;
    }
    const root = makeElement(this.tree, name);
    this.tree.rootId = root.id;
    attach(this.tree, null, root);
    this.stack[0] = { id: root.id, line };
    return effort ? msg.outline.rootEffort : undefined;
  }

  private addBelow(item: Item, depth: number, line: number): string | undefined {
    const { tree, stack } = this;
    if (depth === 0) {
      return msg.outline.oneRoot;
    }
    if (depth > stack.length) {
      return msg.outline.tooDeep;
    }
    stack.length = depth; // close deeper levels
    const parentId = stack[depth - 1].id;
    const parent = node(tree, parentId);
    if (parent.type === ACT) {
      return msg.outline.activityChildren;
    }
    const at = { parentId, parentName: parent.name, depth, line };
    return item.isActivity ? this.addActivity(item, at) : this.addPackage(item, at);
  }

  private addActivity({ name, effort }: Item, { parentId, parentName, depth, line }: Spot): string | undefined {
    const { tree } = this;
    if (parentId === tree.rootId) {
      return msg.outline.activityUnderRoot;
    }
    if (childMode(tree, parentId) === 'elements') {
      return msg.outline.holdsPackages(parentName);
    }
    const a = makeActivity(tree, name, effort);
    attach(tree, parentId, a);
    this.stack[depth] = { id: a.id, line };
    return undefined;
  }

  private addPackage({ name, effort }: Item, { parentId, parentName, depth, line }: Spot): string | undefined {
    const { tree } = this;
    if (childMode(tree, parentId) === 'activities') {
      return msg.outline.holdsActivities(parentName);
    }
    const e = makeElement(tree, name);
    if (effort) {
      e.roughEffort = effort;
      this.roughLine.set(e.id, line);
    }
    attach(tree, parentId, e);
    this.stack[depth] = { id: e.id, line };
    return undefined;
  }
}

export function parseOutline(text: string,
  settings: Partial<Settings> = {}): { tree: Tree; errors: [] } | { tree: null; errors: OutlineError[] } {
  const parser = new OutlineParser(settings);
  parser.parse(text);
  return parser.errors.length ? { tree: null, errors: parser.errors } : { tree: parser.tree, errors: [] };
}

export function toOutline(tree: Tree): string {
  const lines: string[] = [];
  const fmt = (e: Effort | null | undefined): string => {
    if (!e) {
      return '';
    }
    return ` | ${e.value} ${e.value === 1 ? LONG[e.unit].slice(0, -1) : LONG[e.unit]}`;
  };
  const walk = (id: string, depth: number): void => {
    const n = node(tree, id);
    const pad = '  '.repeat(depth);
    if (n.type === ACT) {
      lines.push(`${pad}- ${n.name}${fmt(n.effort)}`);
    }
    else {
      lines.push(`${pad}${n.name}${n.children.length === 0 ? fmt(n.roughEffort) : ''}`);
      n.children.forEach((c) => walk(c, depth + 1));
    }
  };
  walk(tree.rootId, 0);
  return lines.join('\n');
}
