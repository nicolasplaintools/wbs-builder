// The question that comes before a risk is deleted: a small modal popup over the panel (a native dialog, so focus
// stays inside it and Escape cancels). "Delete" runs the action; anything else only closes it.
import { button } from '../ui/button.js';
import { h } from '../ui/dom.js';

export class RiskConfirm {
  private readonly question = h('p', { class: 'confirm-text' });
  private readonly dialog = h('dialog', { class: 'risk-confirm', 'aria-label': 'Delete risk' });
  private onYes: (() => void) | null = null;

  constructor(parent: HTMLElement) {
    const yes = button('Delete', () => this.answer(true), { danger: true });
    this.dialog.append(this.question, h('p', { class: 'confirm-hint' }, 'You can bring it back with Undo.'),
      h('div', { class: 'actions' }, yes, button('Cancel', () => this.answer(false))));
    // keys and clicks in the popup belong to it, not to the panel or the chart behind
    this.dialog.addEventListener('keydown', (e) => e.stopPropagation());
    this.dialog.addEventListener('click', (e) => {
      if (e.target === this.dialog) { // the backdrop
        this.answer(false);
      }
    });
    parent.append(this.dialog);
  }

  get isOpen(): boolean {
    return this.dialog.open;
  }

  ask(title: string, onYes: () => void): void {
    this.onYes = onYes;
    this.question.textContent = `Delete the risk “${title}”?`;
    this.dialog.showModal();
    this.dialog.querySelector('button')?.focus();
  }

  private answer(yes: boolean): void {
    const run = this.onYes;
    this.onYes = null;
    this.dialog.close();
    if (yes) {
      run?.();
    }
  }
}
