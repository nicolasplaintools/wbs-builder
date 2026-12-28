// The node panel at the right of the chart: the selected node's name and effort to edit, its actions (add, mark done,
// print, delete), who is responsible and its risks. It follows the selection. It steps aside while another right panel
// or the print dialog is open, and a click on the chart (or another node) brings it back after it was closed.
import type { NodeFields } from '../model/edit-commands/actions.js';
import type { NewRisk, RiskPatch } from '../model/edit-commands/risk-commands.js';
import { codes } from '../model/numbering.js';
import type { Chart } from '../chart/chart.js';
import { h, isEscape } from '../ui/dom.js';
import { ConfirmPopup } from './confirm-popup.js';
import { NodeActions, type ActionHandlers } from './node-actions.js';
import { NodeForm } from './node-form.js';
import { NodeResponsible } from './node-responsible.js';
import { NodeRisks } from './node-risks.js';
import { msg } from '../i18n/index.js';

export interface NodePanelHandlers extends ActionHandlers {
  onApply: (id: string, fields: NodeFields) => void;
  onClearProgress: (id: string) => void;
  onDiscardNew: (id: string) => void;
  onAssign: (id: string, memberId: string | null) => void;
  onAddRisk: (nodeId: string, fields: NewRisk) => void;
  onEditRisk: (riskId: string, patch: RiskPatch) => void;
  onRemoveRisk: (riskId: string) => void;
  isSuppressed: () => boolean; // the print dialog is the only thing to act on
  othersOpen: () => boolean; // the settings, risk or team panel is open
  closeOthers: () => void;
}

export class NodePanel {
  private readonly title = h('strong');
  private readonly close = h('button', { type: 'button', class: 'side-close', 'aria-label': msg.node.closePanel }, '×');
  private readonly confirm: ConfirmPopup;
  private readonly form: NodeForm;
  private readonly actions: NodeActions;
  private readonly responsible: NodeResponsible;
  private readonly risks: NodeRisks;
  private lastId: string | null = null;
  private pressed = false; // the pointer is down on the chart: the panel does not open under the hand
  private dismissed = false; // closed with ×: the node stays selected, the panel returns with the next click

  constructor(private readonly el: HTMLElement, private readonly chart: Chart,
    private readonly handlers: NodePanelHandlers) {
    const getTree = handlers.getTree;
    this.form = new NodeForm({ getTree, apply: handlers.onApply, clearProgress: handlers.onClearProgress,
      discardNew: handlers.onDiscardNew, finished: () => {
        this.syncActions();
        chart.focus();
      } });
    this.el.replaceChildren(h('div', { class: 'side-head' }, this.title, this.close), this.form.el);
    this.confirm = new ConfirmPopup(this.el.parentElement ?? this.el); // not inside the panel: it may be hidden
    this.actions = new NodeActions(handlers, this.confirm);
    this.responsible = new NodeResponsible({ getTree, assign: handlers.onAssign });
    this.risks = new NodeRisks({ getTree, add: handlers.onAddRisk, edit: handlers.onEditRisk,
      remove: handlers.onRemoveRisk }, this.confirm);
    this.el.append(this.actions.el, this.responsible.el, this.risks.el);
    this.bind();
  }

  private bind(): void {
    this.chart.subscribe(() => this.update());
    this.close.addEventListener('click', () => {
      this.dismissed = true;
      this.update();
      this.chart.focus();
    });
    document.addEventListener('pointerdown', (e) => {
      this.pressed = !!(e.target as Element).closest('#canvas');
    }, true);
    for (const type of ['pointerup', 'pointercancel']) {
      document.addEventListener(type, () => {
        this.pressed = false;
        this.update();
      }, true);
    }
    document.addEventListener('click', (e) => { // not at the press: a drag must not change the layout under the hand
      if (this.dismissed && (e.target as Element).closest('#canvas')) { // back on the chart
        this.dismissed = false;
        this.update();
      }
    });
    this.el.addEventListener('keydown', (e) => {
      if (isEscape(e)) { // the form handles its own Escape
        this.chart.focus();
      }
    });
  }

  // a confirmation is waiting for its answer: the chart keys leave the node alone
  get busy(): boolean {
    return this.actions.busy;
  }

  // something typed in the fields has not been applied
  get editing(): boolean {
    return this.form.editing;
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  // steps aside (another right panel opened); the next selection or click brings it back
  hide(): void {
    this.el.hidden = true;
  }

  refresh(): void {
    this.update();
  }

  // fresh: the node was just added; Cancel then removes it again, Apply keeps whatever name is there
  openForm(id: string, { fresh = false }: { fresh?: boolean } = {}): void {
    this.handlers.closeOthers();
    this.dismissed = false;
    this.update();
    this.form.show(id, { force: true, fresh });
    this.syncActions();
    this.form.focusFirst();
  }

  openConfirm(id: string): void {
    this.actions.openConfirm(id);
  }

  openMarkDone(id: string): void {
    this.actions.openMarkDone(id);
  }

  // the panel shows for a selected node unless it was closed, or the print dialog or another panel is open
  private wanted(id: string | null): id is string {
    return id !== null && !!this.handlers.getTree().nodes[id] && !this.dismissed && !this.handlers.isSuppressed()
      && !this.handlers.othersOpen();
  }

  private update(): void {
    if (this.chart.dragging || this.chart.justDragged) { // the layout stays as it is until the node is dropped
      return;
    }
    const id = this.chart.selected;
    if (id !== this.lastId) {
      this.lastId = id;
      this.dismissed = false;
    }
    const opening = this.el.hidden;
    if (opening && this.pressed) { // it opens when the pointer is released, a drag may be starting
      return;
    }
    const show = this.wanted(id);
    this.el.hidden = !show;
    if (show) {
      this.showNode(id);
    }
    if (show && opening) {
      this.chart.reveal(id); // the chart got narrower: the node must not end up under the panel
    }
  }

  // a node still being added has nothing to act on yet: Cancel already removes it
  private syncActions(): void {
    this.actions.el.hidden = this.form.adding;
  }

  private showNode(id: string): void {
    const code = codes(this.handlers.getTree()).get(id);
    this.title.textContent = code ? msg.node.title(code) : msg.node.project;
    this.form.show(id);
    this.actions.refresh(id);
    this.syncActions();
    this.responsible.refresh(id);
    this.risks.refresh(id);
  }
}
