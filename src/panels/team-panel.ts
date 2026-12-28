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

export interface TeamPanelDeps {
  getTree: () => Tree;
  selected: () => string | null;
  assign: (nodeId: string, memberId: string | null) => void;
  add: (fields: MemberInput) => void;
  edit: (memberId: string, fields: MemberInput) => void;
  remove: (memberId: string) => void;
  onOpen: () => void; // so the other side panels can step aside
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

// "2 nodes · 1 risk", or "nothing assigned"
function usageText(tree: Tree, id: string): string {
  const { nodes, risks } = memberUsage(tree, id);
  const parts = [nodes ? plural(nodes, 'node') : '', risks ? plural(risks, 'risk') : ''].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'nothing assigned';
}

export class TeamPanel {
  private readonly form = new TeamForm({
    save: (fields, id) => this.save(fields, id),
    cancel: () => this.form.close(),
  });
  private readonly confirm: ConfirmPopup;
  private readonly who = h('select', { 'aria-label': 'Responsible for the selected node' });
  private readonly target = h('p', { class: 'team-target' });
  private readonly add = h('button', { type: 'button', title: 'Add a member to the team' }, 'Add member');
  private readonly list = h('ul', { class: 'team-list', 'aria-label': 'Team' });
  private readonly close = h('button', { type: 'button', class: 'side-close', 'aria-label': 'Close team' }, '×');

  constructor(private readonly el: HTMLElement, private readonly toggle: HTMLElement,
    private readonly deps: TeamPanelDeps) {
    this.el.replaceChildren(h('div', { class: 'side-head' }, h('strong', {}, 'Team'), this.close),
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
    this.list.replaceChildren(...(rows.length ? rows : [h('li', { class: 'team-empty' }, 'No team members yet.')]));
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
      ? `Responsible for ${codes(tree).get(id) ?? ''} ${n.name}`
      : 'Select a node on the chart to say who is responsible for it.';
    this.who.replaceChildren(h('option', { value: '' }, 'Nobody'),
      ...tree.team.map((m) => h('option', { value: m.id }, m.role ? `${m.name} (${m.role})` : m.name)));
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
    const edit = this.iconButton(PENCIL, `Edit ${m.name}`, () => this.form.open(m));
    const del = this.iconButton(TRASH, `Remove ${m.name} from the team`, () => this.askRemove(m.id), true);
    return h('li', { class: 'risk-item' },
      h('div', { class: 'member-info' }, h('span', { class: 'member-name' }, m.name),
        h('span', { class: 'risk-meta' }, [m.role, usageText(tree, m.id)].filter(Boolean).join(' · '))),
      edit, del);
  }

  private iconButton(path: string, label: string, run: () => void, danger = false): HTMLButtonElement {
    const b = h('button', { type: 'button', class: `icon-btn${danger ? ' danger' : ''}`, 'aria-label': label,
      title: label.replace(/ .*/, '') }, icon(path));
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
    const lost = [nodes ? `${plural(nodes, 'node')} lose their responsible` : '',
      risks ? `${plural(risks, 'risk')} lose their owner` : ''].filter(Boolean);
    const clears = lost.length ? `${lost.join(' and ')}. Undo brings it all back.` : 'You can bring it back with Undo.';
    this.confirm.ask(`Remove “${m.name}” from the team?`, () => {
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
