// The buttons of the node panel: add a package or an activity, mark done or reopen, print the branch, delete. Which of
// them show depends on the node and on the view. Delete and marking a package done ask first, in the confirm popup.
import { subtreeSummary } from '../model/edit-commands/actions.js';
import { isDone } from '../model/calc/progress.js';
import { canAddActivity, canAddElement, kind, node, subtreeIds, type Tree } from '../model/tree.js';
import { ACT, ELEM, PROG } from '../model/vocab.js';
import { fmtTotal } from '../present/format.js';
import { button } from '../ui/button.js';
import { h } from '../ui/dom.js';
import type { ConfirmPopup } from './confirm-popup.js';

export interface ActionHandlers {
  getTree: () => Tree;
  onAddElement: (id: string) => void;
  onAddActivity: (id: string) => void;
  onMarkDone: (id: string) => void;
  onReopen: (id: string) => void;
  onDelete: (id: string) => void;
  onPrintBranch: (id: string) => void;
}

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

export class NodeActions {
  readonly el: HTMLElement;
  private readonly row = h('div', { class: 'node-actions', role: 'group', 'aria-label': 'Node actions' });
  private readonly note = h('p', { class: 'node-note', role: 'status' });
  private sig = '';
  private forId: string | null = null;

  constructor(private readonly handlers: ActionHandlers, private readonly confirm: ConfirmPopup) {
    this.el = h('div', { class: 'node-section' }, h('h3', { class: 'node-heading' }, 'Actions'), this.row, this.note);
  }

  // rebuilds the buttons only when what they depend on has changed
  refresh(id: string): void {
    const t = this.handlers.getTree();
    const n = node(t, id);
    const sig = `${id}|${kind(t, id)}|${canAddElement(t, id)}|${canAddActivity(t, id)}|${t.view}`
      + `|${n.type === ACT && isDone(n)}|${id === t.rootId}`;
    if (id !== this.forId) {
      this.forId = id;
      this.note.textContent = '';
    }
    if (sig !== this.sig) {
      this.sig = sig;
      this.row.replaceChildren(...this.addButtons(t, id), ...this.progressButtons(t, id), ...this.nodeButtons(t, id));
    }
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

  get busy(): boolean {
    return this.confirm.isOpen;
  }

  openConfirm(id: string): void {
    this.confirm.ask(deleteQuestion(this.handlers.getTree(), id), () => this.handlers.onDelete(id));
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
      this.note.textContent = 'Everything below is already done.';
      return;
    }
    this.note.textContent = '';
    this.confirm.ask(`Mark ${open} ${open === 1 ? 'activity' : 'activities'} as done?`,
      () => this.handlers.onMarkDone(id), 'You can bring it back with Undo.', 'Mark done');
  }
}
