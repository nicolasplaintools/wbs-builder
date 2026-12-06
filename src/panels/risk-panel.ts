// The risk side panel: the register as a list that can be sorted, and the form of the risk being added or edited. A
// click on a risk selects its node on the chart. Every change goes through the deps, so it is an undo step.
import type { NewRisk, RiskPatch } from '../model/edit-commands/risk-commands.js';
import { codes } from '../model/numbering.js';
import { riskLevel, riskScore } from '../model/risks.js';
import { subtreeIds, type Risk, type Tree } from '../model/tree.js';
import { h } from '../ui/dom.js';
import { RiskForm } from './risk-form.js';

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
const ORDERS: [Order, string][] = [['score', 'Score (highest first)'], ['node', 'Node'], ['status', 'Status']];

export class RiskPanel {
  private readonly form = new RiskForm({
    save: (fields, id) => this.save(fields, id),
    remove: (id) => this.removeRisk(id),
    cancel: () => this.form.close(),
  });
  private readonly list = h('ul', { class: 'risk-list', 'aria-label': 'Risks' });
  private readonly order = h('select', { 'aria-label': 'Sort risks by' },
    ...ORDERS.map(([v, l]) => h('option', { value: v }, l)));
  private readonly add = h('button', { type: 'button', title: 'Add a risk to the selected node' }, 'Add risk');
  private readonly close = h('button', { type: 'button', class: 'side-close', 'aria-label': 'Close risks' }, '×');

  constructor(private readonly el: HTMLElement, private readonly toggle: HTMLElement,
    private readonly deps: RiskPanelDeps) {
    this.el.replaceChildren(h('div', { class: 'side-head' }, h('strong', {}, 'Risks'), this.close),
      h('div', { class: 'risk-tools' }, this.order, this.add), this.list, this.form.el);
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
    this.list.replaceChildren(...(rows.length ? rows : [h('li', { class: 'risk-empty' }, 'No risks yet.')]));
  }

  // the selection changed: "Add risk" needs a node
  selectionChanged(): void {
    this.add.disabled = this.deps.selected() === null;
  }

  // opens the form for a new risk on the selected node
  openNew(): void {
    const id = this.deps.selected();
    if (!id) {
      return;
    }
    const tree = this.deps.getTree();
    const code = codes(tree).get(id) ?? '';
    this.form.open(`New risk on ${code} ${tree.nodes[id]?.name ?? ''}`, null);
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

  private row(tree: Tree, r: Risk, code: string): HTMLElement {
    const score = riskScore(r);
    const pick = h('button', { type: 'button', class: `risk-row ${r.id === this.form.editing ? 'sel' : ''}`,
      'aria-label': `${r.title}, score ${score} ${riskLevel(score)}, ${r.status}, on ${code}` },
    h('span', { class: `risk-score ${riskLevel(score)}` }, String(score)),
    h('span', { class: 'risk-title' }, r.title),
    h('span', { class: 'risk-meta' }, `${code} ${tree.nodes[r.nodeId]?.name ?? ''} · ${r.status}`));
    pick.addEventListener('click', () => this.openRisk(r));
    return h('li', {}, pick);
  }

  private openRisk(r: Risk): void {
    this.deps.select(r.nodeId);
    this.form.open('Edit risk', r);
    this.refresh();
  }

  private save(fields: NewRisk, id: string | null): void {
    if (id) {
      this.deps.edit(id, fields);
    }
    else {
      const nodeId = this.deps.selected();
      if (!nodeId) {
        return;
      }
      this.deps.add(nodeId, fields);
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
      if (e.key === 'Escape') {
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
