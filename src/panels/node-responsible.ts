// "Responsible" in the node panel: a dropdown of the team for the selected node. Picking acts at once.
import { node, type Tree } from '../model/tree.js';
import { h } from '../ui/dom.js';
import { msg } from '../i18n/index.js';

export interface ResponsibleDeps {
  getTree: () => Tree;
  assign: (nodeId: string, memberId: string | null) => void;
}

export class NodeResponsible {
  readonly el: HTMLElement;
  private readonly who = h('select', { 'aria-label': msg.common.responsible });
  private readonly hint = h('p', { class: 'risk-hint' }, msg.risk.noTeam);
  private id: string | null = null;
  private sig = '';

  constructor(private readonly deps: ResponsibleDeps) {
    this.el = h('div', { class: 'node-section' }, h('h2', { class: 'node-heading' }, msg.common.responsible), this.who,
      this.hint);
    this.who.addEventListener('change', () => {
      if (this.id !== null) {
        this.deps.assign(this.id, this.who.value || null);
      }
    });
  }

  refresh(id: string): void {
    const t = this.deps.getTree();
    const responsible = node(t, id).responsible ?? '';
    const sig = JSON.stringify([id, responsible, t.team]);
    this.id = id;
    this.hint.hidden = t.team.length > 0;
    if (sig === this.sig) {
      return;
    }
    this.sig = sig;
    this.who.replaceChildren(h('option', { value: '' }, msg.common.nobody),
      ...t.team.map((m) => h('option', { value: m.id }, m.role ? msg.team.member(m.name, m.role) : m.name)));
    this.who.value = responsible;
  }
}
