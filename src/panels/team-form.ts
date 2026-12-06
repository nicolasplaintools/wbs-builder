// The form of the team panel: a new member (added to the team, and given the selected node when there is one) or a
// member being edited. It checks what a form can check (a name); the model checks the rest.
import { NAME_MAX, type Member } from '../model/tree.js';
import { button } from '../ui/button.js';
import { h } from '../ui/dom.js';

export interface MemberInput { name: string; role: string }

export interface TeamFormDeps {
  save: (fields: MemberInput, memberId: string | null) => void;
  cancel: () => void; // only offered while a member is being edited
}

const text = (name: string, label: string): HTMLInputElement =>
  h('input', { type: 'text', name, 'aria-label': label, autocomplete: 'off', maxlength: String(NAME_MAX) });

export class TeamForm {
  readonly el = h('form', { class: 'side-form team-form' });
  private readonly name = text('name', 'Name');
  private readonly role = text('role', 'Role (optional)');
  private readonly heading = h('strong');
  private readonly problem = h('p', { class: 'form-error', role: 'alert' });
  private readonly submit = h('button', { type: 'submit' });
  private readonly cancel: HTMLButtonElement;
  private memberId: string | null = null;

  constructor(private readonly deps: TeamFormDeps) {
    this.cancel = button('Cancel', () => deps.cancel());
    this.el.append(this.heading, h('label', {}, 'Name', this.name), h('label', {}, 'Role (optional)', this.role),
      this.problem, h('div', { class: 'actions' }, this.submit, this.cancel));
    this.el.addEventListener('submit', (e) => {
      e.preventDefault();
      this.send();
    });
    this.startNew('Add to team');
  }

  // the member being edited, or null for a new one
  get editing(): string | null {
    return this.memberId;
  }

  // an empty form for a new member; `submitLabel` says what saving does (it depends on the selected node)
  startNew(submitLabel: string): void {
    this.memberId = null;
    this.heading.textContent = 'New team member';
    this.name.value = '';
    this.role.value = '';
    this.problem.textContent = '';
    this.submit.textContent = submitLabel;
    this.cancel.hidden = true;
  }

  // the label of the button changes with the selection, while nothing is being edited
  relabel(submitLabel: string): void {
    if (this.memberId === null) {
      this.submit.textContent = submitLabel;
    }
  }

  startEdit(m: Member): void {
    this.memberId = m.id;
    this.heading.textContent = 'Edit team member';
    this.name.value = m.name;
    this.role.value = m.role;
    this.problem.textContent = '';
    this.submit.textContent = 'Save';
    this.cancel.hidden = false;
    this.name.focus();
  }

  focus(): void {
    this.name.focus();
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
