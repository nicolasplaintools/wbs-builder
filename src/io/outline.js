// Indented text outline: one node per line, indentation = depth (tab or 2 spaces per level),
// a leading "- " marks an activity, an optional "| 3pd" / "| 12ph" gives effort.
import { attach, childMode, makeActivity, makeElement, node } from '../model/tree.js';

const EFFORT = /^(\d+(?:\.\d+)?)\s*(ph|pd)$/i;

// -> { tree, errors: [{ line, message }] }; tree is null when there are errors
export function parseOutline(text, { hoursPerDay = 8, displayUnit = 'pd' } = {}) {
  const errors = [];
  const err = (line, message) => errors.push({ line, message });
  const tree = { settings: { hoursPerDay, displayUnit }, nodes: {}, rootId: null, seq: 0, parents: new Map() };
  const stack = []; // stack[depth] = { id, line }
  const roughLines = new Map(); // element id -> line of its effort, checked at the end

  text.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1;
    if (!raw.trim()) return;
    const indent = /^[ \t]*/.exec(raw)[0];
    if (indent.includes('\t') && indent.includes(' ')) return err(line, 'Mixes tabs and spaces in the indentation.');
    let depth;
    if (indent.includes('\t')) depth = indent.length;
    else if (indent.length % 2) return err(line, 'Indentation must be a multiple of 2 spaces (or use tabs).');
    else depth = indent.length / 2;

    let body = raw.slice(indent.length).trimEnd();
    const isActivity = body.startsWith('- ');
    if (isActivity) body = body.slice(2);

    let effort = null;
    const bar = body.lastIndexOf('|');
    if (bar >= 0) {
      const m = EFFORT.exec(body.slice(bar + 1).trim());
      if (!m) return err(line, 'Effort must look like "| 3pd" or "| 12ph".');
      effort = { value: Number(m[1]), unit: m[2].toLowerCase() };
      body = body.slice(0, bar);
    }
    const name = body.trim();
    if (!name) return err(line, 'The name is empty.');

    if (tree.rootId === null) {
      if (depth !== 0 || isActivity) return err(line, 'The first line must be the project name, not indented.');
      const root = makeElement(tree, name);
      tree.rootId = root.id;
      attach(tree, null, root);
      stack[0] = { id: root.id, line };
      if (effort) err(line, 'The project itself takes no effort.');
      return;
    }
    if (depth === 0) return err(line, 'Only one project root is allowed; indent this line.');
    if (depth > stack.length) return err(line, 'Indented more than one level deeper than the line above.');
    stack.length = depth; // close deeper levels
    const parentId = stack[depth - 1].id;
    const parent = node(tree, parentId);
    if (parent.type === 'activity') return err(line, 'An activity cannot have children.');

    const mode = childMode(tree, parentId);
    if (isActivity) {
      if (parentId === tree.rootId) return err(line, 'Activities cannot sit directly under the project.');
      if (mode === 'elements') return err(line, `"${parent.name}" already holds child elements, so it cannot take activities.`);
      const a = makeActivity(tree, name, effort);
      attach(tree, parentId, a);
      stack[depth] = { id: a.id, line };
    } else {
      if (mode === 'activities') return err(line, `"${parent.name}" already holds activities, so it cannot take child elements.`);
      const e = makeElement(tree, name);
      if (effort) {
        e.roughEffort = effort;
        roughLines.set(e.id, line);
      }
      attach(tree, parentId, e);
      stack[depth] = { id: e.id, line };
    }
  });

  if (tree.rootId === null && !errors.length) err(1, 'The outline is empty.');
  for (const [id, line] of roughLines) {
    if (tree.nodes[id].children.length) err(line, 'An element with children takes no effort of its own.');
  }
  errors.sort((a, b) => a.line - b.line);
  return errors.length ? { tree: null, errors } : { tree, errors: [] };
}

export function toOutline(tree) {
  const lines = [];
  const fmt = (e) => (e ? ` | ${e.value}${e.unit}` : '');
  const walk = (id, depth) => {
    const n = node(tree, id);
    const pad = '  '.repeat(depth);
    if (n.type === 'activity') lines.push(`${pad}- ${n.name}${fmt(n.effort)}`);
    else {
      lines.push(`${pad}${n.name}${n.children.length ? '' : fmt(n.roughEffort)}`);
      n.children.forEach((c) => walk(c, depth + 1));
    }
  };
  walk(tree.rootId, 0);
  return lines.join('\n');
}
