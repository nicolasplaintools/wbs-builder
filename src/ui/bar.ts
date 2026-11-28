// The inline message bar under the toolbar: plain messages, errors and small forms. No modal dialogs.

import { h } from './dom.js';

interface BarField {
  name: string;
  label: string;
  type?: string;
  value?: string | number;
  min?: number | string;
  step?: number | string;
  options?: (string | [string, string])[];
}
interface BarAction { label: string; run?: (values: Record<string, string>) => void }

type Input = HTMLInputElement | HTMLSelectElement;

function fieldInput(f: BarField): Input {
  if (f.options) {
    return h('select', { name: f.name }, ...f.options.map((o) => {
      const [v, l] = Array.isArray(o) ? o : [o, o];
      return Object.assign(h('option', { value: v }, l), { selected: v === f.value });
    }));
  }
  return h('input', { name: f.name, type: f.type ?? 'text', value: f.value ?? '',
    ...(f.min !== undefined ? { min: f.min } : {}), ...(f.step ? { step: f.step } : {}), required: '' });
}

// the first action submits the form with the field values, the others just run
function actionButtons(actions: BarAction[], close: () => void): HTMLButtonElement[] {
  return actions.map((a, i) => {
    const b = h('button', { type: i === 0 ? 'submit' : 'button' }, a.label);
    if (i > 0) {
      b.addEventListener('click', () => {
        close();
        a.run?.({});
      });
    }
    return b;
  });
}

interface AskSpec { text?: string; fields?: BarField[]; actions: BarAction[] }

function ask(el: HTMLElement, clear: () => void, onClose: (() => void) | undefined,
  { text, fields = [], actions }: AskSpec): void {
  const form = h('form', { class: 'bar-form' });
  if (text) {
    form.append(h('span', { class: 'bar-text' }, text));
  }
  const inputs: Record<string, Input> = {};
  for (const f of fields) {
    const input = fieldInput(f);
    inputs[f.name] = input;
    form.append(h('label', {}, f.label + ' ', input));
  }
  const close = () => {
    clear();
    onClose?.();
  };
  form.append(...actionButtons(actions, close));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const values = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value]));
    close();
    actions[0].run?.(values);
  });
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      close();
    }
  });
  el.replaceChildren(form);
  el.hidden = false;
  el.classList.remove('error');
  (Object.values(inputs).at(0) ?? form.querySelector('button'))?.focus();
}

export class Bar {
  constructor(private readonly el: HTMLElement, private readonly options: { onClose?: () => void } = {}) {}

  readonly clear = (): void => {
    this.el.hidden = true;
    this.el.replaceChildren();
    this.el.classList.remove('error');
  };

  message(text: string | null | undefined, error = false): void {
    if (!text) {
      return this.clear();
    }
    this.el.replaceChildren(text);
    this.el.hidden = false;
    this.el.classList.toggle('error', error);
  }

  // text + optional fields [{ name, label, type, value, min, step, options (values, or [value, label] pairs) }] +
  // actions [{ label, primary, run(values) }]
  ask(spec: AskSpec): void {
    ask(this.el, this.clear, this.options.onClose, spec);
  }
}
