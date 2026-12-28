// The inline message bar under the toolbar: plain messages, errors and small forms. No modal dialogs.

import { h, isEscape } from './dom.js';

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

const FLASH_MS = 3000; // how long a confirmation stays in the bar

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

// the question, then a labelled input per field
function buildForm(text: string | undefined, fields: BarField[]):
  { form: HTMLFormElement; inputs: Record<string, Input> } {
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
  return { form, inputs };
}

// submit runs the first action with the field values; Escape only closes
function bindForm(form: HTMLFormElement, inputs: Record<string, Input>, first: BarAction, close: () => void): void {
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const values = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value]));
    close();
    first.run?.(values);
  });
  form.addEventListener('keydown', (e) => {
    if (isEscape(e)) {
      close();
    }
  });
}

function show(el: HTMLElement, form: HTMLFormElement): void {
  el.replaceChildren(form);
  el.hidden = false;
  el.classList.remove('error');
}

function ask(el: HTMLElement, clear: () => void, onClose: (() => void) | undefined,
  { text, fields = [], actions }: AskSpec): void {
  const { form, inputs } = buildForm(text, fields);
  const close = () => {
    clear();
    onClose?.();
  };
  form.append(...actionButtons(actions, close));
  bindForm(form, inputs, actions[0], close);
  show(el, form);
  (Object.values(inputs).at(0) ?? form.querySelector('button'))?.focus();
}

export class Bar {
  constructor(private readonly el: HTMLElement, private readonly options: { onClose?: () => void } = {}) {}

  get visible(): boolean {
    return !this.el.hidden;
  }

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

  // a message that goes away by itself, unless something else has replaced it in the meantime
  flash(text: string, ms = FLASH_MS): void {
    this.message(text);
    const shown = this.el.firstChild;
    setTimeout(() => {
      if (this.el.firstChild === shown) {
        this.clear();
      }
    }, ms);
  }

  // text + optional fields [{ name, label, type, value, min, step, options (values, or [value, label] pairs) }] +
  // actions [{ label, primary, run(values) }]
  ask(spec: AskSpec): void {
    ask(this.el, this.clear, this.options.onClose, spec);
  }
}
