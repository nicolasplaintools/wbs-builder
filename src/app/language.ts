// The language menu at the top right, filled in to show the language in use. The choice is kept in this browser and
// the page reloads to show it, which drops the undo history, so it asks first when there is something to lose.
import { LANG_KEY, LANGUAGES, lang, msg } from '../i18n/index.js';
import { byId as $, h } from '../ui/dom.js';
import type { App } from './app.js';

function switchLanguage(to: string): void {
  try {
    localStorage.setItem(LANG_KEY, to);
  }
  catch { /* storage blocked: nothing to remember, so the page stays as it is */ }
  location.reload();
}

export function installLanguageSwitch(app: App): void {
  const menu = $<HTMLSelectElement>('lang-toggle');
  menu.append(...LANGUAGES.map((l) => h('option', { value: l.id, lang: l.tag }, l.name)));
  menu.value = lang;
  menu.addEventListener('change', () => {
    const to = menu.value;
    menu.value = lang; // it shows the language in use until the page is in the other one
    if (!app.hasUndo && !app.dirty) {
      switchLanguage(to);
      return;
    }
    app.bar.ask({ text: msg.app.switchQuestion,
      actions: [{ label: msg.app.switchNow, run: () => switchLanguage(to) }, { label: msg.common.cancel }] });
  });
}
