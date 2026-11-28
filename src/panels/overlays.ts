// Floating UI next to the selected node: the context toolbar (with inline delete confirmation)
// and the edit form. Positioned from chart.screenRect, so they follow zoom and pan.
import { subtreeSummary, type NodeFields } from '../model/edit-commands/actions.js';
import { isDone } from '../model/calc/progress.js';
import { canAddActivity, canAddElement, kind, node, subtreeIds, type Tree, type WbsNode } from '../model/tree.js';
import type { Chart } from '../chart/chart.js';
import { button } from '../ui/button.js';
import { h } from '../ui/dom.js';
import { fmtTotal } from '../present/format.js';
import { formLayout, formParts, readForm, type FormParts } from './edit-form.js';
import { ACT, ELEM, PROG } from '../model/vocab.js';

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

const hasActivities = (t: Tree, id: string): boolean => subtreeIds(t, id).some((i) => node(t, i).type === ACT);

// the activities at or below a node that are not done yet
const openActivities = (t: Tree, id: string): number => subtreeIds(t, id).filter((i) => {
  const m = node(t, i);
  return m.type === ACT && !isDone(m);
}).length;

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
    this.bar.addEventListener('keydown', (e) => this.onBarKeydown(e));
  }

  private onBarKeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape' && this.mode === 'confirm') {
      e.stopPropagation();
      this.cancelConfirm();
    }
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
    this.bar.replaceChildren(...this.addButtons(t, id),
      button('Edit', () => this.openForm(id), { title: 'Rename and edit effort (F2)' }),
      ...this.progressButtons(t, id), ...this.nodeButtons(t, id));
  }

  private addButtons(t: Tree, id: string): HTMLElement[] {
    const { onAddElement, onAddActivity } = this.handlers;
    const els: HTMLElement[] = [];
    if (canAddElement(t, id)) {
      els.push(button('+ Package', () => onAddElement(id), { title: 'Add child package (Insert)' }));
    }
    if (canAddActivity(t, id)) {
      els.push(button('+ Activity', () => onAddActivity(id), { title: 'Add activity (Shift+Insert)' }));
    }
    return els;
  }

  // Reopen or Mark done, in the Progress view only
  private progressButtons(t: Tree, id: string): HTMLElement[] {
    if (t.view !== PROG) {
      return [];
    }
    const n = node(t, id);
    if (n.type === ACT && isDone(n)) {
      return [button('Reopen', () => this.handlers.onReopen(id), { title: 'Reopen (D)' })];
    }
    return hasActivities(t, id)
      ? [button('Mark done', () => this.openMarkDone(id), { title: 'Mark done (D)' })]
      : [];
  }

  // what the project root cannot do: print as a branch, be deleted
  private nodeButtons(t: Tree, id: string): HTMLElement[] {
    if (id === t.rootId) {
      return [];
    }
    const print = node(t, id).type === ELEM
      ? [button('Print branch', () => this.handlers.onPrintBranch(id), { title: 'Print this branch to PDF' })]
      : [];
    return [...print, button('Delete', () => this.openConfirm(id), { danger: true, title: 'Delete (Delete)' })];
  }

  // the bar shows a question with a confirming and a cancelling button
  private ask(id: string, { question, yesLabel, danger = false, yes }: Question): void {
    const text = h('span', { class: 'ctx-text' }, question);
    const confirm = button(yesLabel, () => {
      this.endConfirm();
      yes();
      this.returnFocus();
    }, danger ? { danger: true } : {});
    const cancel = button('Cancel', () => this.cancelConfirm());
    this.bar.replaceChildren(text, confirm, cancel);
    this.enterConfirm(id);
    confirm.focus();
  }

  private enterConfirm(id: string): void {
    this.mode = 'confirm';
    this.forId = id;
    this.pop.hidden = true;
    this.update();
  }

  private cancelConfirm(): void {
    this.endConfirm();
    this.update();
    this.returnFocus();
  }

  openConfirm(id: string): void {
    this.dismissed = false;
    this.ask(id, { question: deleteQuestion(this.handlers.getTree(), id), yesLabel: 'Delete', danger: true,
      yes: () => this.handlers.onDelete(id) });
  }

  // marking a package done touches every activity below it, so it asks first and names how many
  openMarkDone(id: string): void {
    const t = this.handlers.getTree();
    if (node(t, id).type === ACT) {
      this.handlers.onMarkDone(id);
      return;
    }
    const open = openActivities(t, id);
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
    const form = formParts(t, id, n);
    this.fillForm(id, n, form, fresh);
    this.enterForm(id);
    const first = form.progress?.actual ?? form.name;
    first.focus();
    first.select();
  }

  // puts the fields and buttons in the popover; submit applies, Escape and Cancel discard
  private fillForm(id: string, n: WbsNode, form: FormParts, fresh: boolean): void {
    const problem = h('p', { class: 'form-error', role: 'alert', hidden: '' });
    const discard = () => this.discard(id, fresh);
    const clear = this.clearButton(id, n, form);
    const buttons = [...(clear ? [clear] : []), h('button', { type: 'submit' }, 'Apply'), button('Cancel', discard)];
    this.pop.replaceChildren(...formLayout(form, problem, buttons));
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
  }

  private discard(id: string, fresh: boolean): void {
    this.close();
    if (fresh) {
      this.handlers.onDiscardNew(id);
    }
  }

  private enterForm(id: string): void {
    this.mode = 'form';
    this.forId = id;
    this.bar.hidden = true;
    this.update();
  }

  private clearButton(id: string, n: WbsNode, form: FormParts): HTMLButtonElement | null {
    if (!form.progress || n.type !== ACT || !(n.actual || n.remaining)) {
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
      + `|${n.type === ACT && isDone(n)}`;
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
    const id = this.chart.selected;
    this.followSelection(id);
    const rect = this.visibleRect(id);
    if (!rect || !id) {
      this.bar.hidden = true;
      this.pop.hidden = true;
    }
    else if (this.mode === 'form') {
      this.place(this.pop, rect, { over: true });
    }
    else {
      this.showBar(id, rect);
    }
  }

  private showBar(id: string, rect: NonNullable<ReturnType<Chart['screenRect']>>): void {
    const t = this.handlers.getTree();
    if (this.mode === 'actions') {
      this.refreshActions(t, id);
    }
    // above the node; for activities below it, so the work package header stays visible
    this.place(this.bar, rect, { below: node(t, id).type === ACT });
  }

  private onPointerDown(e: PointerEvent): void {
    const target = e.target as Node;
    if (this.mode === 'form' && !this.pop.contains(target)) {
      this.close();
    }
    if (this.container.contains(target)) {
      this.restoreBar();
    }
    else if (!this.bar.contains(target) && !this.pop.contains(target)) { // the toolbar, the settings panel, the page
      this.dismissBar();
    }
  }

  // back on the chart: the bar returns
  private restoreBar(): void {
    if (this.dismissed) {
      this.dismissed = false;
      this.update();
    }
  }

  private dismissBar(): void {
    if (this.mode === 'confirm') {
      this.endConfirm();
    }
    this.dismissed = true;
    this.update();
  }
}

export const createOverlays = (container: HTMLElement, chart: Chart, handlers: OverlayHandlers): Overlays =>
  new Overlays(container, chart, handlers);
