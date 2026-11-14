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
interface Question { question: string; yesLabel: string; danger?: boolean; yes: () => void }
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

function button(label: string, run: () => void,
  { danger = false, title }: { danger?: boolean; title?: string } = {}): HTMLButtonElement {
  const b = h('button', { type: 'button', ...(danger ? { class: 'danger' } : {}), ...(title ? { title } : {}) },
    label);
  b.addEventListener('click', run);
  return b;
}

const hasActivities = (t: Tree, id: string): boolean => subtreeIds(t, id).some((i) => node(t, i).type === 'activity');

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

// the text of the delete confirmation: what goes with the node
function deleteQuestion(t: Tree, id: string): string {
  const { nodes, hours, recorded } = subtreeSummary(t, id);
  const { displayUnit, hoursPerDay } = t.settings;
  return `Delete “${node(t, id).name}”? ${nodes} node${nodes === 1 ? '' : 's'}, `
    + `${fmtTotal(hours, displayUnit, hoursPerDay)} go with it.`
    + (recorded > 0 ? ` Includes ${fmtTotal(recorded, displayUnit, hoursPerDay)} of recorded work.` : '');
}

class Overlays {
  private readonly bar = h('div', { class: 'ctx', role: 'toolbar', 'aria-label': 'Node actions' });
  private readonly pop = h('form', { class: 'popover', 'aria-label': 'Edit node' });
  private mode: 'actions' | 'confirm' | 'form' = 'actions';
  private forId: string | null = null;
  private barSig = '';
  private dismissed = false; // a click outside the chart hid the bar; the node stays selected

  constructor(private readonly container: HTMLElement, private readonly chart: Chart,
    private readonly handlers: OverlayHandlers) {
    this.bar.hidden = true;
    this.pop.hidden = true;
    container.append(this.bar, this.pop);
    chart.subscribe(() => this.update());
    document.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    this.bar.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.mode === 'confirm') {
        e.stopPropagation();
        this.endConfirm();
        this.update();
        this.returnFocus();
      }
    });
  }

  get busy(): boolean {
    return this.mode !== 'actions';
  }

  get editing(): boolean {
    return this.mode === 'form';
  }

  private returnFocus(): void {
    this.chart.focus();
  }

  private endConfirm(): void {
    this.mode = 'actions';
    this.barSig = '';
  }

  private place(elm: HTMLElement, rect: { x: number; y: number; w: number; h: number },
    { over = false, below = false } = {}): void {
    const { w, h: ch } = this.chart.size;
    elm.hidden = false;
    const ew = elm.offsetWidth;
    const eh = elm.offsetHeight;
    const left = Math.max(4, Math.min(w - ew - 4, rect.x + rect.w / 2 - ew / 2));
    let top = over ? rect.y + rect.h / 2 - eh / 2 : below ? rect.y + rect.h + 8 : rect.y - eh - 8;
    if (!over && !below && top < 4) {
      top = rect.y + rect.h + 18; // below, clear of the collapse chevron
    }
    elm.style.left = `${left}px`;
    elm.style.top = `${Math.max(4, Math.min(ch - eh - 4, top))}px`;
  }

  private buildActions(id: string): void {
    const t = this.handlers.getTree();
    const { onAddElement, onAddActivity, onReopen, onPrintBranch } = this.handlers;
    const els: HTMLElement[] = [];
    if (canAddElement(t, id)) {
      els.push(button('+ Package', () => onAddElement(id), { title: 'Add child package (Insert)' }));
    }
    if (canAddActivity(t, id)) {
      els.push(button('+ Activity', () => onAddActivity(id), { title: 'Add activity (Shift+Insert)' }));
    }
    els.push(button('Edit', () => this.openForm(id), { title: 'Rename and edit effort (F2)' }));
    if (t.view === 'progress') {
      const n = node(t, id);
      if (n.type === 'activity' && isDone(n)) {
        els.push(button('Reopen', () => onReopen(id), { title: 'Reopen (D)' }));
      }
      else if (hasActivities(t, id)) {
        els.push(button('Mark done', () => this.openMarkDone(id), { title: 'Mark done (D)' }));
      }
    }
    if (id !== t.rootId && node(t, id).type === 'element') {
      els.push(button('Print branch', () => onPrintBranch(id), { title: 'Print this branch to PDF' }));
    }
    if (id !== t.rootId) {
      els.push(button('Delete', () => this.openConfirm(id), { danger: true, title: 'Delete (Delete)' }));
    }
    this.bar.replaceChildren(...els);
  }

  // the bar shows a question with a confirming and a cancelling button
  private ask(id: string, { question, yesLabel, danger = false, yes }: Question): void {
    const text = h('span', { class: 'ctx-text' }, question);
    const confirm = button(yesLabel, () => {
      this.endConfirm();
      yes();
      this.returnFocus();
    }, danger ? { danger: true } : {});
    const cancel = button('Cancel', () => {
      this.endConfirm();
      this.update();
      this.returnFocus();
    });
    this.bar.replaceChildren(text, confirm, cancel);
    this.mode = 'confirm';
    this.forId = id;
    this.pop.hidden = true;
    this.update();
    confirm.focus();
  }

  openConfirm(id: string): void {
    this.dismissed = false;
    this.ask(id, { question: deleteQuestion(this.handlers.getTree(), id), yesLabel: 'Delete', danger: true,
      yes: () => this.handlers.onDelete(id) });
  }

  // marking a package done touches every activity below it, so it asks first and names how many
  openMarkDone(id: string): void {
    const t = this.handlers.getTree();
    if (node(t, id).type === 'activity') {
      this.handlers.onMarkDone(id);
      return;
    }
    const open = subtreeIds(t, id).filter((i) => {
      const m = node(t, i);
      return m.type === 'activity' && !isDone(m);
    }).length;
    if (!open) {
      this.bar.replaceChildren(h('span', { class: 'ctx-text' }, 'Everything below is already done.'));
      return;
    }
    this.ask(id, { question: `Mark ${open} ${open === 1 ? 'activity' : 'activities'} as done?`, yesLabel: 'Mark done',
      yes: () => this.handlers.onMarkDone(id) });
  }

  // fresh: the node was just added; Escape or Cancel then removes it again (no undo entry), Enter keeps whatever name
  // is there
  openForm(id: string, { fresh = false }: { fresh?: boolean } = {}): void {
    this.dismissed = false;
    const t = this.handlers.getTree();
    const n = node(t, id);
    const name = h('input',
      { type: 'text', name: 'name', placeholder: n.type === 'activity' ? NAME_HINT.activity : NAME_HINT.element,
        'aria-label': 'Name', maxlength: String(NAME_MAX) });
    name.value = n.name;
    const { rows, ...parts } = effortParts(t, id, n);
    const form: FormParts = { name, ...parts };
    const problem = h('p', { class: 'form-error', role: 'alert', hidden: '' });
    const discard = () => {
      this.close();
      if (fresh) {
        this.handlers.onDiscardNew(id);
      }
    };
    const clear = this.clearButton(id, n, form);
    this.pop.replaceChildren(h('label', { class: 'row' }, h('span', {}, 'Name'), name), ...rows, problem,
      h('div', { class: 'actions' }, ...(clear ? [clear] : []), h('button', { type: 'submit' }, 'Apply'),
        button('Cancel', discard)));
    this.pop.onsubmit = (e) => {
      e.preventDefault();
      this.submitForm(id, form, problem);
    };
    this.pop.onkeydown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        discard();
      }
    };
    this.mode = 'form';
    this.forId = id;
    this.bar.hidden = true;
    this.update();
    const first = form.progress?.actual ?? name;
    first.focus();
    first.select();
  }

  private clearButton(id: string, n: WbsNode, form: FormParts): HTMLButtonElement | null {
    if (!form.progress || n.type !== 'activity' || !(n.actual || n.remaining)) {
      return null;
    }
    return button('Clear progress', () => {
      this.close();
      this.handlers.onClearProgress(id);
    }, { title: 'Forget actual and remaining effort' });
  }

  private submitForm(id: string, form: FormParts, problem: HTMLElement): void {
    const read = readForm(form);
    if ('error' in read) { // the form stays open, nothing changes
      problem.textContent = read.error;
      problem.hidden = false;
      read.field.setAttribute('aria-invalid', 'true');
      read.field.focus();
      return;
    }
    this.close();
    this.handlers.onApply(id, read.fields);
  }

  private close(): void {
    this.endConfirm();
    this.pop.hidden = true;
    this.update();
    this.returnFocus();
  }

  // a different selection ends the edit or confirmation; the bar comes back
  private followSelection(id: string | null): void {
    if (id !== this.forId && this.mode !== 'actions') {
      this.endConfirm();
      this.pop.hidden = true;
    }
    if (id !== this.forId) {
      this.dismissed = false;
    }
    this.forId = id;
  }

  // rebuild the action buttons only when what they depend on has changed
  private refreshActions(t: Tree, id: string): void {
    const n = node(t, id);
    const sig = `${id}|${kind(t, id)}|${canAddElement(t, id)}|${canAddActivity(t, id)}|${t.view}`
      + `|${n.type === 'activity' && isDone(n)}`;
    if (sig !== this.barSig) {
      this.barSig = sig;
      this.buildActions(id);
    }
  }

  // where the selected node is on screen, or null when no bar or form should show
  private visibleRect(id: string | null): ReturnType<Chart['screenRect']> {
    const { chart } = this;
    if (!id || chart.dragging || chart.justDragged || this.dismissed) {
      return null;
    }
    if (this.mode === 'actions' && this.handlers.isBarSuppressed?.()) {
      return null;
    }
    return chart.screenRect(id);
  }

  private update(): void {
    const { chart, bar, pop } = this;
    const id = chart.selected;
    this.followSelection(id);
    const rect = this.visibleRect(id);
    if (!rect || !id) {
      bar.hidden = true;
      pop.hidden = true;
      return;
    }
    const t = this.handlers.getTree();
    if (this.mode === 'form') {
      this.place(pop, rect, { over: true });
      return;
    }
    if (this.mode === 'actions') {
      this.refreshActions(t, id);
    }
    // above the node; for activities below it, so the work package header stays visible
    this.place(bar, rect, { below: node(t, id).type === 'activity' });
  }

  private onPointerDown(e: PointerEvent): void {
    const target = e.target as Node;
    if (this.mode === 'form' && !this.pop.contains(target)) {
      this.close();
    }
    if (this.container.contains(target)) {
      if (this.dismissed) { // back on the chart: the bar returns
        this.dismissed = false;
        this.update();
      }
    }
    else if (!this.bar.contains(target) && !this.pop.contains(target)) { // the toolbar, the settings panel, the page
      if (this.mode === 'confirm') {
        this.endConfirm();
      }
      this.dismissed = true;
      this.update();
    }
  }
}

export const createOverlays = (container: HTMLElement, chart: Chart, handlers: OverlayHandlers): Overlays =>
  new Overlays(container, chart, handlers);
