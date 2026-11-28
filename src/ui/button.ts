// A push button that runs a function.
import { h } from './dom.js';

export function button(label: string, run: () => void,
  { danger = false, title }: { danger?: boolean; title?: string } = {}): HTMLButtonElement {
  const b = h('button', { type: 'button', ...(danger ? { class: 'danger' } : {}), ...(title ? { title } : {}) },
    label);
  b.addEventListener('click', run);
  return b;
}
