// The form of the team panel: a new member (added to the team, and given the selected node when there is one) or a
// member being edited. It checks what a form can check (a name); the model checks the rest.
import { NAME_MAX, type Member } from '../model/tree.js';
import { button } from '../ui/button.js';
import { h } from '../ui/dom.js';

export interface MemberInput { name: string; role: string }

export interface TeamFormDeps {
  save: (fields: MemberInput, memberId: string | null) => void;
  cancel: () => void;
}

const text = (name: string, label: string): HTMLInputElement =>
  h('input', { type: 'text', name, 'aria-label': label, autocomplete: 'off', maxlength: String(NAME_MAX) });

export class TeamForm {
  readonly el = h('form', { class: 'side-form team-form', hidden: '' });
  private readonly name = text('name', 'Name');
  private readonly role = text('role', 'Role (optional)');
  private readonly heading = h('strong');
  private readonly problem = h('p', { class: 'form-error', role: 'alert' });
  private readonly submit = h('button', { type: 'submit' });
  private memberId: string | null = null;

  constructor(private readonly deps: TeamFormDeps) {
    this.el.append(this.heading, h('label', {}, 'Name', this.name), h('label', {}, 'Role (optional)', this.role),
      this.problem, h('div', { class: 'actions' }, this.submit, button('Cancel', () => deps.cancel())));
    this.el.addEventListener('submit', (e) => {
      e.preventDefault();
      this.send();
    });
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  // the member being edited, or null for a new one or a closed form
  get editing(): string | null {
    return this.isOpen ? this.memberId : null;
  }

  // opened empty for a new member, or filled for one being edited
  open(m: Member | null): void {
    this.memberId = m ? m.id : null;
    this.heading.textContent = m ? 'Edit team member' : 'New team member';
    this.name.value = m ? m.name : '';
    this.role.value = m ? m.role : '';
    this.problem.textContent = '';
    this.submit.textContent = m ? 'Save' : 'Add to team';
    this.el.hidden = false;
    this.name.focus();
  }

  close(): void {
    this.memberId = null;
    this.el.hidden = true;
  }

  private send(): void {
    if (!this.name.value.trim()) {
      this.problem.textContent = 'A team member needs a name.';
      this.name.focus();
      return;
    }
    this.deps.save({ name: this.name.value, role: this.role.value }, this.memberId);
  }
}
