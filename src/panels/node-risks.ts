// "Risks" in the node panel: the risks of the selected node, a pencil and a trash on each, and Add risk, which opens
// the same form the risk panel uses. Every change goes through the deps, so it is an undo step.
import type { NewRisk, RiskPatch } from '../model/edit-commands/risk-commands.js';
import { codes } from '../model/numbering.js';
import { riskLevel, riskScore } from '../model/risks.js';
import type { Risk, Tree } from '../model/tree.js';
import { h } from '../ui/dom.js';
import { iconButton } from '../ui/icon-button.js';
import { PENCIL, TRASH } from '../ui/icon.js';
import type { ConfirmPopup } from './confirm-popup.js';
import { RiskForm } from './risk-form.js';

export interface NodeRisksDeps {
  getTree: () => Tree;
  add: (nodeId: string, fields: NewRisk) => void;
  edit: (riskId: string, patch: RiskPatch) => void;
  remove: (riskId: string) => void;
}

export class NodeRisks {
  readonly el: HTMLElement;
  private readonly form = new RiskForm({
    save: (fields, id) => this.save(fields, id),
    cancel: () => this.form.close(),
    team: () => this.deps.getTree().team,
  }, false);
  private readonly list = h('ul', { class: 'risk-list', 'aria-label': 'Risks of this node' });
  private readonly add = h('button', { type: 'button', title: 'Add a risk to this node' }, 'Add risk');
  private id: string | null = null;
  private sig = '';

  constructor(private readonly deps: NodeRisksDeps, private readonly confirm: ConfirmPopup) {
    this.el = h('div', { class: 'node-section' },
      h('div', { class: 'node-risks-head' }, h('h3', { class: 'node-heading' }, 'Risks'), this.add), this.list,
      this.form.el);
    this.add.addEventListener('click', () => this.openNew());
  }

  // the node changed: a form left open belongs to the node before it, so it closes
  refresh(id: string): void {
    const t = this.deps.getTree();
    if (id !== this.id || (this.form.editing !== null && !t.risks.some((r) => r.id === this.form.editing))) {
      this.form.close();
    }
    this.id = id;
    const mine = t.risks.filter((r) => r.nodeId === id);
    const sig = JSON.stringify([mine, this.form.editing]);
    if (sig === this.sig) {
      return;
    }
    this.sig = sig;
    const rows = mine.map((r) => this.row(r));
    this.list.replaceChildren(...(rows.length ? rows : [h('li', { class: 'risk-empty' }, 'No risks on this node.')]));
  }

  private openNew(): void {
    const t = this.deps.getTree();
    if (this.id !== null) {
      this.form.open(`New risk on ${codes(t).get(this.id) ?? ''} ${t.nodes[this.id]?.name ?? ''}`, null);
    }
  }

  private row(r: Risk): HTMLElement {
    const score = riskScore(r);
    return h('li', { class: 'risk-item' },
      h('div', { class: 'risk-row', 'aria-label': `${r.title}, score ${score} ${riskLevel(score)}, ${r.status}` },
        h('span', { class: `risk-score ${riskLevel(score)}` }, String(score)),
        h('span', { class: 'risk-title' }, r.title), h('span', { class: 'risk-meta' }, r.status)),
      iconButton(PENCIL, `Edit risk ${r.title}`, () => this.form.open('Edit risk', r), { title: 'Edit' }),
      iconButton(TRASH, `Delete risk ${r.title}`, () => this.askDelete(r), { danger: true, title: 'Delete' }));
  }

  private askDelete(r: Risk): void {
    this.confirm.ask(`Delete the risk “${r.title}”?`, () => {
      this.form.close();
      this.deps.remove(r.id);
    });
  }

  private save(fields: NewRisk, riskId: string | null): void {
    if (riskId) {
      this.deps.edit(riskId, fields);
    }
    else if (this.id !== null) {
      this.deps.add(this.id, fields);
    }
    this.form.close();
    this.sig = '';
    if (this.id !== null) {
      this.refresh(this.id);
    }
  }
}
