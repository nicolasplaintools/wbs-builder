// Page chrome that does not touch the project: the light/dark toggle and the phone menu.
import { byId } from '../ui/dom.js';

function isDark(): boolean {
  const chosen = document.documentElement.dataset['theme'];
  return chosen ? chosen === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
}

function rememberTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem('npt-theme', theme === 'dark' ? 'kon' : 'seiji'); // shared with the other tools
  }
  catch {
    /* storage blocked: the toggle still works */
  }
}

// the remembered choice is applied before first paint by theme-init.js
function initThemeToggle(): void {
  byId('theme-toggle').addEventListener('click', () => {
    const next = isDark() ? 'light' : 'dark';
    document.documentElement.dataset['theme'] = next;
    rememberTheme(next);
  });
}

function initPhoneMenu(): void {
  const more = byId('more');
  const setMenu = (open: boolean): void => {
    more.classList.toggle('open', open);
    byId('menu-toggle').setAttribute('aria-expanded', String(open));
  };
  byId('menu-toggle').addEventListener('click', () => setMenu(!more.classList.contains('open')));
  more.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    const closing = ['new', 'open', 'save', 'print', 'settings', 'risks-toggle', 'team-toggle', 'fit', 'view-plan',
      'view-progress'];
    if (b && closing.includes(b.id)) {
      setMenu(false);
    }
  });
}

export function initShell(): void {
  initThemeToggle();
  initPhoneMenu();
}
