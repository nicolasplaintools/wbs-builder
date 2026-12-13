// A small square button with an icon and a label for assistive technology.
import { h } from './dom.js';
import { icon } from './icon.js';

export function iconButton(path: string, label: string, run: () => void,
  { danger = false, title = label }: { danger?: boolean; title?: string } = {}): HTMLButtonElement {
  const b = h('button', { type: 'button', class: `icon-btn${danger ? ' danger' : ''}`, 'aria-label': label, title },
    icon(path));
  b.addEventListener('click', run);
  return b;
}
