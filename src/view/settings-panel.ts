// The settings side panel: opens on the right of the chart, applies each change as it is made. The checkbox for
// showing activities lives here too; main.ts wires it (a view option, not saved with the project).
import type { Settings, Unit } from '../model/tree.js';
import { h } from './dom.js';
import { PD, PH } from '../model/vocab.js';

export function createSettingsPanel(el: HTMLElement, toggle: HTMLElement, deps: {
  get: () => Settings;
  apply: (patch: Partial<Settings>) => void;
}) {
  const hours = h('input', { id: 'set-hours', name: 'hours', type: 'number', min: '0.5', max: '24', step: '0.5' });
  const unit = h('select', { id: 'set-unit', name: 'unit' },
    h('option', { value: PD }, 'person-days'), h('option', { value: PH }, 'person-hours'));
  const activities = h('input', { id: 'show-activities', type: 'checkbox', checked: '' });
  const close = h('button', { type: 'button', class: 'side-close', 'aria-label': 'Close settings' }, '×');

  el.replaceChildren(
    h('div', { class: 'side-head' }, h('strong', {}, 'Project settings'), close),
    h('form', { class: 'side-form' },
      h('label', { for: 'set-hours' }, 'Hours per person-day'), hours,
      h('label', { for: 'set-unit' }, 'Show totals in'), unit,
      h('label', { class: 'side-check' }, activities, ' Show activities')),
  );
  el.querySelector('form')!.addEventListener('submit', (e) => e.preventDefault());

  // show the project's values (also puts a refused entry back)
  function refresh(): void {
    const s = deps.get();
    hours.value = String(s.hoursPerDay);
    unit.value = s.displayUnit;
  }
  hours.addEventListener('change', () => {
    deps.apply({ hoursPerDay: Number(hours.value) }); refresh();
  });
  unit.addEventListener('change', () => {
    deps.apply({ displayUnit: unit.value as Unit }); refresh();
  });

  function setOpen(open: boolean): void {
    el.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      refresh(); hours.focus();
    }
  }
  toggle.addEventListener('click', () => setOpen(!!el.hidden));
  close.addEventListener('click', () => {
    setOpen(false); toggle.focus();
  });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      setOpen(false); toggle.focus();
    }
  });

  return { refresh, get isOpen() {
    return !el.hidden;
  } };
}
