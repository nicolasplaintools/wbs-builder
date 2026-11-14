// Indented text outline: one node per line, indentation = depth (tab or 2 spaces per level),
// a leading "- " marks an activity and takes effort, "| 3 person-days" or "| 12 person-hours"; the same on a package
// line
// is its rough estimate, allowed only on a planning package (one that ends up with no children).
import { attach, childMode, cleanName, element, makeActivity, makeElement, node, type Effort, type Settings, type Tree,
  type Unit } from '../model/tree.js';

const EFFORT = /^(\d+(?:\.\d+)?)\s*(person-hours?|person-days?|ph|pd)$/i;
const UNIT_OF: Record<string,
  Unit> = { ph: 'ph', pd: 'pd', 'person-hour': 'ph', 'person-hours': 'ph', 'person-day': 'pd', 'person-days': 'pd' };
const LONG: Record<Unit, string> = { ph: 'person-hours', pd: 'person-days' };

// -> { tree, errors: [{ line, message }] }; tree is null when there are errors
export interface OutlineError { line: number; message: string }

export function parseOutline(text: string,
  { hoursPerDay = 8,
    displayUnit = 'pd' }: Partial<Settings> = {}): { tree: Tree; errors: [] } | { tree: null; errors: OutlineError[] } {
  const errors: OutlineError[] = [];
  const err = (line: number, message: string): void => {
    errors.push({ line, message });
  };
  const tree: Tree = { settings: { hoursPerDay, displayUnit }, nodes: {}, rootId: '', view: 'plan', seq: 0,
    parents: new Map() };
  const stack: { id: string; line: number }[] = []; // stack[depth] = { id, line }
  const roughLine = new Map<string, number>(); // package id -> line that gave it a rough estimate

  text.split(/\r\n|\r|\n/).forEach((raw, i) => {
    const line = i + 1;
    if (!raw.trim()) {
      return;
    }
    const indent = /^[ \t]*/.exec(raw)![0];
    if (indent.includes('\t') && indent.includes(' ')) {
      return err(line, 'Mixes tabs and spaces in the indentation.');
    }
    let depth: number;
    if (indent.includes('\t')) {
      depth = indent.length;
    }
    else if (indent.length % 2) {
      return err(line, 'Indentation must be a multiple of 2 spaces (or use tabs).');
    }
    else {
      depth = indent.length / 2;
    }

    let body = raw.slice(indent.length).trimEnd();
    const isActivity = body === '-' || body.startsWith('- ');
    if (isActivity) {
      body = body.slice(1);
    }

    let effort: Effort | null = null;
    const bar = body.lastIndexOf('|');
    if (bar >= 0) {
      const m = EFFORT.exec(body.slice(bar + 1).trim());
      if (!m) {
        return err(line, 'Effort must look like "| 3 person-days" or "| 12 person-hours".');
      }
      effort = { value: Number(m[1]), unit: UNIT_OF[m[2].toLowerCase()] };
      body = body.slice(0, bar);
    }
    const name = cleanName(body);
    if (!name) {
      return err(line, 'The name is empty.');
    }

    if (tree.rootId === '') {
      if (depth !== 0 || isActivity) {
        return err(line, 'The first line must be the project name, not indented.');
      }
      const root = makeElement(tree, name);
      tree.rootId = root.id;
      attach(tree, null, root);
      stack[0] = { id: root.id, line };
      if (effort) {
        err(line, 'The project itself takes no effort.');
      }
      return;
    }
    if (depth === 0) {
      return err(line, 'Only one project root is allowed; indent this line.');
    }
    if (depth > stack.length) {
      return err(line, 'Indented more than one level deeper than the line above.');
    }
    stack.length = depth; // close deeper levels
    const parentId = stack[depth - 1].id;
    const parent = node(tree, parentId);
    if (parent.type === 'activity') {
      return err(line, 'An activity cannot have children.');
    }

    const mode = childMode(tree, parentId);
    if (isActivity) {
      if (parentId === tree.rootId) {
        return err(line, 'Activities cannot sit directly under the project.');
      }
      if (mode === 'elements') {
        return err(line,
        `"${parent.name}" already holds child packages, so it cannot take activities.`);
      }
      const a = makeActivity(tree, name, effort);
      attach(tree, parentId, a);
      stack[depth] = { id: a.id, line };
    }
    else {
      if (mode === 'activities') {
        return err(line,
        `"${parent.name}" already holds activities, so it cannot take child packages.`);
      }
      const e = makeElement(tree, name);
      if (effort) {
        e.roughEffort = effort; roughLine.set(e.id, line);
      }
      attach(tree, parentId, e);
      stack[depth] = { id: e.id, line };
    }
  });

  for (const [id, line] of roughLine) {
    if (element(tree, id).children.length) {
      err(line, 'Only a package with nothing below it takes a rough estimate; this one holds other lines. '
        + 'Start an activity line with "- " to give it effort.');
    }
  }
  if (tree.rootId === '' && !errors.length) {
    err(1, 'The outline is empty.');
  }
  errors.sort((a, b) => a.line - b.line);
  return errors.length ? { tree: null, errors } : { tree, errors: [] };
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
    if (n.type === 'activity') {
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
