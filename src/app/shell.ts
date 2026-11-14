// Page chrome that does not touch the project: the light/dark toggle and the phone menu.
import { byId } from '../view/dom.js';

export function initShell(): void {
  const root = document.documentElement;

  // the remembered choice is applied before first paint by theme-init.js
  byId('theme-toggle').addEventListener('click', () => {
    const chosen = root.dataset['theme'];
    const dark = chosen ? chosen === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    const next = dark ? 'light' : 'dark';
    root.dataset['theme'] = next;
    try {
      localStorage.setItem('npt-theme', next === 'dark' ? 'kon' : 'seiji'); // shared with the other tools
    }
    catch {
      /* storage blocked: the toggle still works */
    }
  });

  const more = byId('more');
  const setMenu = (open: boolean): void => {
    more.classList.toggle('open', open);
    byId('menu-toggle').setAttribute('aria-expanded', String(open));
  };
  byId('menu-toggle').addEventListener('click', () => setMenu(!more.classList.contains('open')));
  more.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    const closing = ['new', 'open', 'save', 'print', 'settings', 'fit', 'view-plan', 'view-progress'];
    if (b && closing.includes(b.id)) {
      setMenu(false);
    }
  });
}
