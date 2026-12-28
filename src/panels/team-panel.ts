// The team side panel: the team with what each member holds, who the selected node is assigned to, and a form (opened
// by "Add member" or the pencil) to add or edit a member. A new member is not assigned to anything: the user picks
// them in the dropdown. Every change goes through the deps, so it is an undo step.
import { codes } from '../model/numbering.js';
import { memberUsage } from '../model/team.js';
import type { Member, Tree } from '../model/tree.js';
import { h, isEscape } from '../ui/dom.js';
import { PENCIL, TRASH, icon } from '../ui/icon.js';
import { ConfirmPopup } from './confirm-popup.js';
import { TeamForm, type MemberInput } from './team-form.js';
import { msg } from '../i18n/index.js';

export interface TeamPanelDeps {
  getTree: () => Tree;
  selected: () => string | null;
  assign: (nodeId: string, memberId: string | null) => void;
  add: (fields: MemberInput) => void;
  edit: (memberId: string, fields: MemberInput) => void;
  remove: (memberId: string) => void;
  onOpen: () => void; // so the other side panels can step aside
}

// "2 nodes · 1 risk", or "nothing assigned"
function usageText(tree: Tree, id: string): string {
  const { nodes, risks } = memberUsage(tree, id);
  const parts = [nodes ? msg.team.nodes(nodes) : '', risks ? msg.team.risks(risks) : ''].filter(Boolean);
  return parts.length ? parts.join(' · ') : msg.team.nothing;
}

interface IconSpec { label: string; title: string; danger?: boolean }

export class TeamPanel {
  private readonly form = new TeamForm({
    save: (fields, id) => this.save(fields, id),
    cancel: () => this.form.close(),
  });
  private readonly confirm: ConfirmPopup;
  private readonly who = h('select', { 'aria-label': msg.team.responsibleFor });
  private readonly target = h('p', { class: 'team-target' });
  private readonly add = h('button', { type: 'button', title: msg.team.addTitle }, msg.team.add);
  private readonly list = h('ul', { class: 'team-list', 'aria-label': msg.common.team });
  private readonly close = h('button', { type: 'button', class: 'side-close', 'aria-label': msg.team.close }, '×');

  constructor(private readonly el: HTMLElement, private readonly toggle: HTMLElement,
    private readonly deps: TeamPanelDeps) {
    this.el.replaceChildren(h('div', { class: 'side-head' }, h('strong', {}, msg.common.team), this.close),
      this.list, this.target, h('div', { class: 'risk-tools' }, this.who, this.add), this.form.el);
    this.add.addEventListener('click', () => this.form.open(null));
    this.confirm = new ConfirmPopup(this.el);
    this.who.addEventListener('change', () => this.assignSelected());
    this.bindOpenClose();
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  // redraws what depends on the project; the form keeps what was typed
  refresh(): void {
    const tree = this.deps.getTree();
    if (this.form.editing !== null && !tree.team.some((m) => m.id === this.form.editing)) {
      this.form.close(); // the member being edited is gone (undone, or removed)
    }
    this.showTarget(tree);
    const rows = tree.team.map((m) => this.row(tree, m));
    this.list.replaceChildren(...(rows.length ? rows : [h('li', { class: 'team-empty' }, msg.team.empty)]));
  }

  // the selection changed: the dropdown follows the node
  selectionChanged(): void {
    this.showTarget(this.deps.getTree());
  }

  // "Responsible for 1.2 Design" and the dropdown with the team, or a hint when no node is selected
  private showTarget(tree: Tree): void {
    const id = this.deps.selected();
    const n = id === null ? undefined : tree.nodes[id];
    this.who.hidden = !n;
    this.target.textContent = n && id
      ? msg.team.target(codes(tree).get(id) ?? '', n.name)
      : msg.team.noTarget;
    this.who.replaceChildren(h('option', { value: '' }, msg.common.nobody),
      ...tree.team.map((m) => h('option', { value: m.id }, m.role ? msg.team.member(m.name, m.role) : m.name)));
    this.who.value = n?.responsible ?? '';
    // a node has at most one responsible: once it is set, there is nobody left to add for it
    this.add.hidden = !!n?.responsible;
    if (this.add.hidden && this.form.editing === null) {
      this.form.close();
    }
  }

  private assignSelected(): void {
    const id = this.deps.selected();
    if (id !== null) {
      this.deps.assign(id, this.who.value || null);
    }
    this.refresh();
  }

  private row(tree: Tree, m: Member): HTMLElement {
    const edit = this.iconButton(PENCIL, { label: msg.team.editNamed(m.name), title: msg.common.edit },
      () => this.form.open(m));
    const del = this.iconButton(TRASH, { label: msg.team.removeNamed(m.name), title: msg.team.remove, danger: true },
      () => this.askRemove(m.id));
    return h('li', { class: 'risk-item' },
      h('div', { class: 'member-info' }, h('span', { class: 'member-name' }, m.name),
        h('span', { class: 'risk-meta' }, [m.role, usageText(tree, m.id)].filter(Boolean).join(' · '))),
      edit, del);
  }

  private iconButton(path: string, { label, title, danger = false }: IconSpec, run: () => void): HTMLButtonElement {
    const b = h('button', { type: 'button', class: `icon-btn${danger ? ' danger' : ''}`, 'aria-label': label,
      title }, icon(path));
    b.addEventListener('click', run);
    return b;
  }

  // asks first; says what the removal clears
  private askRemove(id: string): void {
    const tree = this.deps.getTree();
    const m = tree.team.find((x) => x.id === id);
    if (!m) {
      return;
    }
    const { nodes, risks } = memberUsage(tree, id);
    const clears = nodes || risks ? msg.team.lose(nodes, risks) : msg.confirm.undoHint;
    this.confirm.ask(msg.team.removeQuestion(m.name), () => {
      this.deps.remove(id);
      this.refresh();
    }, clears);
  }

  private save(fields: MemberInput, id: string | null): void {
    if (id) {
      this.deps.edit(id, fields);
    }
    else {
      this.deps.add(fields);
    }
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
    this.toggle.focus();
  }

  hide(): void {
    this.setOpen(false);
  }

  setOpen(open: boolean): void {
    this.el.hidden = !open;
    this.toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      this.deps.onOpen();
      this.refresh();
      (this.who.hidden ? this.add : this.who).focus();
    }
  }
}
