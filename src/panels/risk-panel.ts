// The risk side panel: the register as a list that can be sorted, and the form of the risk being added or edited. A
// click on a risk selects its node on the chart. Every change goes through the deps, so it is an undo step.
import type { NewRisk, RiskPatch } from '../model/edit-commands/risk-commands.js';
import { codes } from '../model/numbering.js';
import { riskLevel, riskScore } from '../model/risks.js';
import { subtreeIds, type Risk, type Tree } from '../model/tree.js';
import { h, isEscape } from '../ui/dom.js';
import { PENCIL, TRASH, icon } from '../ui/icon.js';
import { ConfirmPopup } from './confirm-popup.js';
import { RiskForm } from './risk-form.js';
import { msg } from '../i18n/index.js';

export interface RiskPanelDeps {
  getTree: () => Tree;
  selected: () => string | null;
  select: (nodeId: string) => void;
  add: (nodeId: string, fields: NewRisk) => void;
  edit: (riskId: string, patch: RiskPatch) => void;
  remove: (riskId: string) => void;
  onOpen: () => void; // so the other side panel can step aside
}

type Order = 'score' | 'node' | 'status';
const orders = (): [Order, string][] =>
  [['score', msg.risk.byScore], ['node', msg.risk.byNode], ['status', msg.risk.byStatus]];

interface IconSpec { label: string; title: string; danger?: boolean }

export class RiskPanel {
  private readonly form = new RiskForm({
    save: (fields, id) => this.save(fields, id),
    cancel: () => this.form.close(),
    team: () => this.deps.getTree().team,
  });
  private readonly confirm: ConfirmPopup;
  private target: string | null = null; // the node a new risk in the form goes to
  private readonly list = h('ul', { class: 'risk-list', 'aria-label': msg.risk.register });
  private readonly order = h('select', { 'aria-label': msg.risk.sortBy },
    ...orders().map(([v, l]) => h('option', { value: v }, l)));
  private readonly add = h('button', { type: 'button', title: msg.risk.addToSelected }, msg.risk.add);
  private readonly close = h('button', { type: 'button', class: 'side-close', 'aria-label': msg.risk.close }, '×');

  constructor(private readonly el: HTMLElement, private readonly toggle: HTMLElement,
    private readonly deps: RiskPanelDeps) {
    this.el.replaceChildren(h('div', { class: 'side-head' }, h('strong', {}, msg.common.risks), this.close),
      h('div', { class: 'risk-tools' }, this.order, this.add), this.list, this.form.el);
    this.confirm = new ConfirmPopup(this.el);
    this.order.addEventListener('change', () => this.refresh());
    this.add.addEventListener('click', () => this.openNew());
    this.bindOpenClose();
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  // redraws the list; the form is left alone unless its risk is gone (undone, or its node deleted)
  refresh(): void {
    const tree = this.deps.getTree();
    const gone = this.form.editing !== null && !tree.risks.some((r) => r.id === this.form.editing);
    if (gone) {
      this.form.close();
    }
    this.add.disabled = this.deps.selected() === null;
    const label = codes(tree);
    const rows = this.sorted(tree).map((r) => this.row(tree, r, label.get(r.nodeId) ?? ''));
    this.list.replaceChildren(...(rows.length ? rows : [h('li', { class: 'risk-empty' }, msg.risk.none)]));
  }

  // the selection changed: "Add risk" needs a node, and a risk being added follows the node that was clicked
  selectionChanged(): void {
    const id = this.deps.selected();
    this.add.disabled = id === null;
    if (id !== null && id !== this.target && this.form.isNew) {
      this.target = id;
      this.form.retitle(this.headingFor(id));
    }
  }

  private headingFor(id: string): string {
    const tree = this.deps.getTree();
    return msg.risk.newOn(codes(tree).get(id) ?? '', tree.nodes[id]?.name ?? '');
  }

  // opens the form for a new risk on the selected node
  openNew(): void {
    const id = this.deps.selected();
    if (!id) {
      return;
    }
    this.target = id;
    this.form.open(this.headingFor(id), null);
  }

  private sorted(tree: Tree): Risk[] {
    const place = new Map(subtreeIds(tree, tree.rootId).map((id, i) => [id, i]));
    const at = (r: Risk): number => place.get(r.nodeId) ?? 0;
    const by: Record<Order, (a: Risk, b: Risk) => number> = {
      score: (a, b) => riskScore(b) - riskScore(a),
      node: (a, b) => at(a) - at(b),
      status: (a, b) => a.status.localeCompare(b.status),
    };
    return [...tree.risks].sort((a, b) => by[this.order.value as Order](a, b) || at(a) - at(b));
  }

  // one risk: the line that selects its node, and the buttons to edit and delete it
  private row(tree: Tree, r: Risk, code: string): HTMLElement {
    const score = riskScore(r);
    const status = msg.common.riskStatus[r.status];
    const spoken = msg.risk.row(r.title, score, msg.common.riskLevel[riskLevel(score)], status);
    const pick = h('button', { type: 'button', class: `risk-row ${r.id === this.form.editing ? 'sel' : ''}`,
      'aria-label': msg.risk.onNode(spoken, code), title: msg.risk.showNode },
    h('span', { class: `risk-score ${riskLevel(score)}` }, String(score)),
    h('span', { class: 'risk-title' }, r.title),
    h('span', { class: 'risk-meta' }, `${code} ${tree.nodes[r.nodeId]?.name ?? ''} · ${status}`));
    pick.addEventListener('click', () => this.deps.select(r.nodeId));
    return h('li', { class: 'risk-item' }, pick,
      this.iconButton(PENCIL, { label: msg.risk.editNamed(r.title), title: msg.common.edit },
        () => this.openRisk(r)),
      this.iconButton(TRASH, { label: msg.risk.deleteNamed(r.title), title: msg.common.delete, danger: true },
        () => this.askDelete(r.id)));
  }

  private iconButton(path: string, { label, title, danger = false }: IconSpec, run: () => void): HTMLButtonElement {
    const b = h('button', { type: 'button', class: `icon-btn${danger ? ' danger' : ''}`, 'aria-label': label,
      title }, icon(path));
    b.addEventListener('click', run);
    return b;
  }

  private openRisk(r: Risk): void {
    this.deps.select(r.nodeId);
    this.form.open(msg.risk.editHeading, r);
    this.refresh();
  }

  // asks first; the risk is deleted only when the popup is confirmed
  private askDelete(id: string): void {
    const r = this.deps.getTree().risks.find((x) => x.id === id);
    if (r) {
      this.confirm.ask(msg.risk.deleteQuestion(r.title), () => this.removeRisk(id));
    }
  }

  // the node's badge was clicked: show the panel with that node selected
  openFor(nodeId: string): void {
    this.deps.select(nodeId);
    this.setOpen(true);
  }

  private save(fields: NewRisk, id: string | null): void {
    if (id) {
      this.deps.edit(id, fields);
    }
    else {
      if (!this.target || !this.deps.getTree().nodes[this.target]) {
        return;
      }
      this.deps.add(this.target, fields);
    }
    this.form.close();
    this.refresh();
  }

  private removeRisk(id: string): void {
    this.deps.remove(id);
    this.form.close();
    this.refresh();
  }

  private bindOpenClose(): void {
    this.toggle.addEventListener('click', () => this.setOpen(!!this.el.hidden));
    this.close.addEventListener('click', () => this.closePanel());
    this.el.addEventListener('keydown', (e) => {
      if (isEscape(e)) {
        this.closePanel();
      }
    });
  }

  closePanel(): void {
    this.setOpen(false);
  }

  setOpen(open: boolean): void {
    this.el.hidden = !open;
    this.toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      this.deps.onOpen();
      this.refresh();
      this.order.focus(); // so Escape is heard by the panel
    }
  }
}
