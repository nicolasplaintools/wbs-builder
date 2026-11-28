// The edit form of a node: the fields it offers for this kind of node, how they are laid out, and what they read as.
import type { NodeFields } from '../model/edit-commands/actions.js';
import { parseEffortInput } from '../model/calc/effort.js';
import { NAME_MAX, canSetRough, type Effort, type Tree, type Unit, type WbsNode } from '../model/tree.js';
import { button } from '../ui/button.js';
import { h } from '../ui/dom.js';
import { ProgressFields } from './progress-fields.js';
import { ACT, PD, PH, PROG } from '../model/vocab.js';

interface EffortRow { row: HTMLElement; value: HTMLInputElement; unit: HTMLSelectElement }

const NAME_HINT: Record<'element' | 'activity', string> = {
  element: 'Deliverable, named with a noun (e.g. “User manual”)',
  activity: 'Action, verb + noun (e.g. “Design API”)',
};

export interface FormParts {
  rows: HTMLElement[];
  name: HTMLInputElement;
  effort: EffortRow | null;
  rough: EffortRow | null;
  progress: ProgressFields | null;
}

type EffortParts = Omit<FormParts, 'name'>;

// the form's values as node fields, or the first problem and the field it belongs to
export function readForm(form: FormParts): { fields: NodeFields } | { error: string; field: HTMLInputElement } {
  const fields: NodeFields = { name: form.name.value };
  for (const [key, row] of [['effort', form.effort], ['rough', form.rough]] as const) {
    if (!row) {
      continue;
    }
    const parsed = parseEffortInput(row.value.value);
    if (parsed.error !== undefined) {
      return { error: parsed.error, field: row.value };
    }
    fields[key] = parsed.value === null ? null : { value: parsed.value, unit: row.unit.value as Unit };
  }
  const read = form.progress?.read();
  if (read?.error !== undefined) {
    return { error: read.error, field: read.field };
  }
  if (read) {
    Object.assign(fields, read);
  }
  return { fields };
}

function effortRow(label: string, effort: Effort | null | undefined, defaultUnit: Unit): EffortRow {
  const value = h('input',
    { type: 'text', inputmode: 'decimal', autocomplete: 'off', name: 'value', placeholder: '—',
      'aria-label': `${label} value` });
  if (effort) {
    value.value = String(effort.value);
  }
  const unit = h('select', { name: 'unit', 'aria-label': `${label} unit` },
    h('option', { value: PD }, 'person-days'), h('option', { value: PH }, 'person-hours'));
  unit.value = effort?.unit ?? defaultUnit;
  return { row: h('label', { class: 'row' }, h('span', {}, label), value, unit), value, unit };
}

// while tracking, the plan is read-only until "Edit plan" is chosen
function planLockRows(effort: EffortRow): HTMLElement[] {
  const { value, unit } = effort;
  value.disabled = unit.disabled = true;
  const edit = button('Edit plan', () => {
    value.disabled = unit.disabled = false;
    edit.parentElement?.remove();
    value.focus();
  }, { title: 'Change the planned effort' });
  edit.classList.add('link');
  return [h('div', { class: 'row-link' }, edit)];
}

// the effort rows an edit form offers for this kind of node
function effortParts(t: Tree, id: string, n: WbsNode): EffortParts {
  const parts: EffortParts = { rows: [], effort: null, rough: null, progress: null };
  if (n.type === ACT) {
    const tracking = t.view === PROG;
    const effort = effortRow(tracking ? 'Planned' : 'Effort', n.effort, t.settings.displayUnit);
    parts.effort = effort;
    parts.rows.push(effort.row);
    if (tracking) {
      parts.rows.push(...planLockRows(effort));
      parts.progress = new ProgressFields(n, t, effort);
      parts.rows.push(...parts.progress.rows);
    }
  }
  else if (canSetRough(t, id)) { // a planning package may carry a rough top-down estimate
    parts.rough = effortRow('Rough estimate', n.roughEffort, t.settings.displayUnit);
    parts.rows.push(parts.rough.row);
  }
  return parts;
}

function nameInput(n: WbsNode): HTMLInputElement {
  const name = h('input',
    { type: 'text', name: 'name', placeholder: n.type === ACT ? NAME_HINT.activity : NAME_HINT.element,
      'aria-label': 'Name', maxlength: String(NAME_MAX) });
  name.value = n.name;
  return name;
}

export function formParts(t: Tree, id: string, n: WbsNode): FormParts {
  return { name: nameInput(n), ...effortParts(t, id, n) };
}

// what the popover holds: the name and effort rows, room for a problem, and the buttons
export function formLayout({ name, rows }: FormParts, problem: HTMLElement, buttons: HTMLElement[]): HTMLElement[] {
  return [h('label', { class: 'row' }, h('span', {}, 'Name'), name), ...rows, problem,
    h('div', { class: 'actions' }, ...buttons)];
}
