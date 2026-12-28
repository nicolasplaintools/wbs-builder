// The question that comes before something is deleted or changed in bulk: a small modal popup (a native dialog, so
// focus stays inside it and Escape cancels). The confirming button ("Delete" unless told otherwise) runs the action;
// anything else only closes it.
import { button } from '../ui/button.js';
import { h } from '../ui/dom.js';
import { msg } from '../i18n/index.js';

export class ConfirmPopup {
  private readonly question = h('p', { class: 'confirm-text' });
  private readonly hint = h('p', { class: 'confirm-hint' });
  private readonly dialog = h('dialog', { class: 'confirm-popup', 'aria-label': msg.confirm.label });
  private readonly yes = button(msg.common.delete, () => this.answer(true), { danger: true });
  private onYes: (() => void) | null = null;

  constructor(parent: HTMLElement) {
    this.dialog.append(this.question, this.hint,
      h('div', { class: 'actions' }, this.yes, button(msg.common.cancel, () => this.answer(false))));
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

  // the hint says what follows from yes; by default that Undo brings it back
  ask(question: string, onYes: () => void, hint = msg.confirm.undoHint, yesLabel = msg.common.delete): void {
    this.onYes = onYes;
    this.yes.textContent = yesLabel;
    this.question.textContent = question;
    this.hint.textContent = hint;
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
