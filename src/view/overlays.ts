// Floating UI next to the selected node: the context toolbar (with inline delete confirmation)
// and the edit form. Positioned from chart.screenRect, so they follow zoom and pan.
import { subtreeSummary, type NodeFields } from '../model/actions.js';
import { parseEffortInput } from '../model/effort.js';
import { isDone } from '../model/progress.js';
import { NAME_MAX, canAddActivity, canAddElement, canSetRough, kind, node, subtreeIds, type Effort, type Tree,
  type Unit, type WbsNode } from '../model/tree.js';
import type { Chart } from './chart.js';
import { h } from './dom.js';
import { fmtTotal } from './format.js';
import { createProgressFields } from './progress-fields.js';

export interface OverlayHandlers {
  getTree: () => Tree;
  onAddElement: (id: string) => void;
  onAddActivity: (id: string) => void;
  onApply: (id: string, fields: NodeFields) => void;
  onMarkDone: (id: string) => void;
  onReopen: (id: string) => void;
  onClearProgress: (id: string) => void;
  onDelete: (id: string) => void;
  onDiscardNew: (id: string) => void;
  onPrintBranch: (id: string) => void;
  isBarSuppressed?: () => boolean;
}
interface EffortRow { row: HTMLElement; value: HTMLInputElement; unit: HTMLSelectElement }

const NAME_HINT: Record<'element' | 'activity', string> = {
  element: 'Deliverable, named with a noun (e.g. “User manual”)',
  activity: 'Action, verb + noun (e.g. “Design API”)',
};

interface FormParts {
  name: HTMLInputElement;
  effort: EffortRow | null;
  rough: EffortRow | null;
  progress: ReturnType<typeof createProgressFields> | null;
}

type EffortParts = Omit<FormParts, 'name'> & { rows: HTMLElement[] };

// the form's values as node fields, or the first problem and the field it belongs to
function readForm(form: FormParts): { fields: NodeFields } | { error: string; field: HTMLInputElement } {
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

export function createOverlays(container: HTMLElement, chart: Chart,
  { getTree, onAddElement, onAddActivity, onApply, onMarkDone, onReopen, onClearProgress, onDelete, onDiscardNew,
    onPrintBranch, isBarSuppressed = () => false }: OverlayHandlers) {
  const bar = h('div', { class: 'ctx', role: 'toolbar', 'aria-label': 'Node actions' });
  const pop = h('form', { class: 'popover', 'aria-label': 'Edit node' });
  bar.hidden = true;
  pop.hidden = true;
  container.append(bar, pop);

  let mode: 'actions' | 'confirm' | 'form' = 'actions';
  let forId: string | null = null;
  let barSig = '';
  let dismissed = false; // a click outside the chart hid the bar; the node stays selected

  const returnFocus = () => chart.focus();

  function place(elm: HTMLElement, rect: { x: number; y: number; w: number; h: number },
    { over = false, below = false } = {}): void {
    const { w, h: ch } = chart.size;
    elm.hidden = false;
    const ew = elm.offsetWidth;
    const eh = elm.offsetHeight;
    const left = Math.max(4, Math.min(w - ew - 4, rect.x + rect.w / 2 - ew / 2));
    let top = over ? rect.y + rect.h / 2 - eh / 2 : below ? rect.y + rect.h + 8 : rect.y - eh - 8;
    if (!over && !below && top < 4) {
      top = rect.y + rect.h + 18;
    } // below, clear of the collapse chevron
    elm.style.left = `${left}px`;
    elm.style.top = `${Math.max(4, Math.min(ch - eh - 4, top))}px`;
  }

  function button(label: string, run: () => void,
    { danger = false, title }: { danger?: boolean; title?: string } = {}): HTMLButtonElement {
    const b = h('button', { type: 'button', ...(danger ? { class: 'danger' } : {}), ...(title ? { title } : {}) },
      label);
    b.addEventListener('click', run);
    return b;
  }

  const hasActivities = (t: Tree, id: string): boolean => subtreeIds(t, id).some((i) => node(t, i).type === 'activity');

  function buildActions(id: string): void {
    const t = getTree();
    const els: HTMLElement[] = [];
    if (canAddElement(t, id)) {
      els.push(button('+ Package', () => onAddElement(id),
        { title: 'Add child package (Insert)' }));
    }
    if (canAddActivity(t, id)) {
      els.push(button('+ Activity', () => onAddActivity(id),
        { title: 'Add activity (Shift+Insert)' }));
    }
    els.push(button('Edit', () => openForm(id), { title: 'Rename and edit effort (F2)' }));
    if (t.view === 'progress') {
      const n = node(t, id);
      if (n.type === 'activity' && isDone(n)) {
        els.push(button('Reopen', () => onReopen(id), { title: 'Reopen (D)' }));
      }
      else if (hasActivities(t, id)) {
        els.push(button('Mark done', () => openMarkDone(id), { title: 'Mark done (D)' }));
      }
    }
    if (id !== t.rootId
      && node(t, id).type === 'element') {
      els.push(button('Print branch', () => onPrintBranch(id),
        { title: 'Print this branch to PDF' }));
    }
    if (id !== t.rootId) {
      els.push(button('Delete', () => openConfirm(id), { danger: true, title: 'Delete (Delete)' }));
    }
    bar.replaceChildren(...els);
  }

  function openConfirm(id: string): void {
    dismissed = false;
    const t = getTree();
    const { nodes, hours, recorded } = subtreeSummary(t, id);
    const { displayUnit, hoursPerDay } = t.settings;
    const text = h('span', { class: 'ctx-text' },
      `Delete “${node(t, id).name}”? ${nodes} node${nodes === 1 ? '' : 's'}, `
      + `${fmtTotal(hours, displayUnit, hoursPerDay)} go with it.`
      + (recorded > 0 ? ` Includes ${fmtTotal(recorded, displayUnit, hoursPerDay)} of recorded work.` : ''));
    const yes = button('Delete', () => {
      mode = 'actions'; barSig = ''; onDelete(id); returnFocus();
    },
    { danger: true });
    const no = button('Cancel', () => {
      mode = 'actions'; barSig = ''; update(); returnFocus();
    });
    bar.replaceChildren(text, yes, no);
    mode = 'confirm';
    forId = id;
    pop.hidden = true;
    update();
    yes.focus();
  }

  // marking a package done touches every activity below it, so it asks first and names how many
  function openMarkDone(id: string): void {
    const t = getTree();
    const n = node(t, id);
    if (n.type === 'activity') {
      onMarkDone(id); return;
    }
    const open = subtreeIds(t, id).filter((i) => {
      const m = node(t, i);
      return m.type === 'activity' && !isDone(m);
    }).length;
    if (!open) {
      bar.replaceChildren(h('span', { class: 'ctx-text' }, 'Everything below is already done.')); return;
    }
    const text = h('span', { class: 'ctx-text' }, `Mark ${open} ${open === 1 ? 'activity' : 'activities'} as done?`);
    const yes = button('Mark done', () => {
      mode = 'actions'; barSig = ''; onMarkDone(id); returnFocus();
    });
    const no = button('Cancel', () => {
      mode = 'actions'; barSig = ''; update(); returnFocus();
    });
    bar.replaceChildren(text, yes, no);
    mode = 'confirm';
    forId = id;
    pop.hidden = true;
    update();
    yes.focus();
  }

  function effortRow(label: string, effort: Effort | null | undefined, defaultUnit: Unit): EffortRow {
    const value = h('input',
      { type: 'text', inputmode: 'decimal', autocomplete: 'off', name: 'value', placeholder: '—',
        'aria-label': `${label} value` });
    if (effort) {
      value.value = String(effort.value);
    }
    const unit = h('select', { name: 'unit', 'aria-label': `${label} unit` },
      h('option', { value: 'pd' }, 'person-days'), h('option', { value: 'ph' }, 'person-hours'));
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
    if (n.type === 'activity') {
      const tracking = t.view === 'progress';
      const effort = effortRow(tracking ? 'Planned' : 'Effort', n.effort, t.settings.displayUnit);
      parts.effort = effort;
      parts.rows.push(effort.row);
      if (tracking) {
        parts.rows.push(...planLockRows(effort));
        parts.progress = createProgressFields(n, t, effort);
        parts.rows.push(...parts.progress.rows);
      }
    }
    else if (canSetRough(t, id)) { // a planning package may carry a rough top-down estimate
      parts.rough = effortRow('Rough estimate', n.roughEffort, t.settings.displayUnit);
      parts.rows.push(parts.rough.row);
    }
    return parts;
  }

  // fresh: the node was just added; Escape or Cancel then removes it again (no undo entry), Enter keeps whatever name
  // is there
  function openForm(id: string, { fresh = false }: { fresh?: boolean } = {}): void {
    dismissed = false;
    const t = getTree();
    const n = node(t, id);
    const name = h('input',
      { type: 'text', name: 'name', placeholder: n.type === 'activity' ? NAME_HINT.activity : NAME_HINT.element,
        'aria-label': 'Name', maxlength: String(NAME_MAX) });
    name.value = n.name;
    const { rows, ...parts } = effortParts(t, id, n);
    const form: FormParts = { name, ...parts };
    const problem = h('p', { class: 'form-error', role: 'alert', hidden: '' });
    const apply = h('button', { type: 'submit' }, 'Apply');
    const discard = () => {
      close(); if (fresh) {
        onDiscardNew(id);
      }
    };
    const cancel = button('Cancel', discard);
    const clear = form.progress && n.type === 'activity' && (n.actual || n.remaining)
      ? button('Clear progress', () => {
        close(); onClearProgress(id);
      },
      { title: 'Forget actual and remaining effort' })
      : null;
    pop.replaceChildren(h('label', { class: 'row' }, h('span', {}, 'Name'), name), ...rows, problem,
      h('div', { class: 'actions' }, ...(clear ? [clear] : []), apply, cancel));
    pop.onsubmit = (e) => {
      e.preventDefault();
      const read = readForm(form);
      if ('error' in read) { // the form stays open, nothing changes
        problem.textContent = read.error;
        problem.hidden = false;
        read.field.setAttribute('aria-invalid', 'true');
        read.field.focus();
        return;
      }
      close();
      onApply(id, read.fields);
    };
    pop.onkeydown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation(); discard();
      }
    };
    mode = 'form';
    forId = id;
    bar.hidden = true;
    update();
    const first = form.progress?.actual ?? name;
    first.focus();
    first.select();
  }

  function close(): void {
    mode = 'actions';
    barSig = '';
    pop.hidden = true;
    update();
    returnFocus();
  }

  // a different selection ends the edit or confirmation; the bar comes back
  function followSelection(id: string | null): void {
    if (id !== forId && mode !== 'actions') {
      mode = 'actions'; pop.hidden = true; barSig = '';
    }
    if (id !== forId) {
      dismissed = false;
    }
    forId = id;
  }

  // rebuild the action buttons only when what they depend on has changed
  function refreshActions(t: Tree, id: string): void {
    const n = node(t, id);
    const sig = `${id}|${kind(t, id)}|${canAddElement(t, id)}|${canAddActivity(t, id)}|${t.view}`
      + `|${n.type === 'activity' && isDone(n)}`;
    if (sig !== barSig) {
      barSig = sig; buildActions(id);
    }
  }

  function update(): void {
    const id = chart.selected;
    followSelection(id);
    const rect = id && !chart.dragging && !chart.justDragged && chart.screenRect(id);
    if (!rect || dismissed || (mode === 'actions' && isBarSuppressed())) {
      bar.hidden = true;
      pop.hidden = true;
      return;
    }
    const t = getTree();
    if (mode === 'form') {
      place(pop, rect, { over: true }); return;
    }
    if (mode === 'actions') {
      refreshActions(t, id);
    }
    // above the node; for activities below it, so the work package header stays visible
    place(bar, rect, { below: node(t, id).type === 'activity' });
  }

  chart.subscribe(update);
  document.addEventListener('pointerdown', (e) => {
    const target = e.target as Node;
    if (mode === 'form' && !pop.contains(target)) {
      close();
    }
    if (container.contains(target)) {
      if (dismissed) {
        dismissed = false; update();
      } // back on the chart: the bar returns
    }
    else if (!bar.contains(target) && !pop.contains(target)) { // the toolbar, the settings panel, the page
      if (mode === 'confirm') {
        mode = 'actions'; barSig = '';
      }
      dismissed = true;
      update();
    }
  });
  bar.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && mode === 'confirm') {
      e.stopPropagation();
      mode = 'actions';
      barSig = '';
      update();
      returnFocus();
    }
  });

  return { openForm, openConfirm, openMarkDone, get busy() {
    return mode !== 'actions';
  },
  get editing() {
    return mode === 'form';
  } };
}
