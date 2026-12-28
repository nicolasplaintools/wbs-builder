// The settings side panel: opens on the right of the chart, applies each change as it is made. The checkbox for
// showing activities lives here too; main.ts wires it (a view option, not saved with the project).
import type { Settings, Unit } from '../model/tree.js';
import { h, isEscape } from '../ui/dom.js';
import { PD, PH } from '../model/vocab.js';

interface SettingsDeps {
  get: () => Settings;
  apply: (patch: Partial<Settings>) => void;
  onOpen: () => void; // so the other side panel can step aside
}

export class SettingsPanel {
  private readonly hours = h('input', { id: 'set-hours', name: 'hours', type: 'number', min: '0.5', max: '24',
    step: '0.5' });
  private readonly unit = h('select', { id: 'set-unit', name: 'unit' },
    h('option', { value: PD }, 'person-days'), h('option', { value: PH }, 'person-hours'));
  private readonly activities = h('input', { id: 'show-activities', type: 'checkbox', checked: '' });
  private readonly close = h('button', { type: 'button', class: 'side-close', 'aria-label': 'Close settings' }, '×');

  constructor(private readonly el: HTMLElement, private readonly toggle: HTMLElement,
    private readonly deps: SettingsDeps) {
    this.mount();
    this.bindFields();
    this.bindOpenClose();
  }

  private mount(): void {
    this.el.replaceChildren(
      h('div', { class: 'side-head' }, h('strong', {}, 'Project settings'), this.close),
      h('form', { class: 'side-form' },
        h('label', { for: 'set-hours' }, 'Hours per person-day'), this.hours,
        h('label', { for: 'set-unit' }, 'Show totals in'), this.unit,
        h('label', { class: 'side-check' }, this.activities, ' Show activities')),
    );
    this.el.querySelector('form')!.addEventListener('submit', (e) => e.preventDefault());
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  // show the project's values (also puts a refused entry back)
  refresh(): void {
    const s = this.deps.get();
    this.hours.value = String(s.hoursPerDay);
    this.unit.value = s.displayUnit;
  }

  private bindFields(): void {
    this.hours.addEventListener('change', () => {
      this.deps.apply({ hoursPerDay: Number(this.hours.value) });
      this.refresh();
    });
    this.unit.addEventListener('change', () => {
      this.deps.apply({ displayUnit: this.unit.value as Unit });
      this.refresh();
    });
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

  hide(): void {
    this.setOpen(false);
  }

  private closePanel(): void {
    this.setOpen(false);
    this.toggle.focus();
  }

  private setOpen(open: boolean): void {
    this.el.hidden = !open;
    this.toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      this.deps.onOpen();
      this.refresh();
      this.hours.focus();
    }
  }
}
