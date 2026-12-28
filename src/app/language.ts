// The EN | 日本語 switch at the top right, with the language in use filled in. The choice is kept in this browser and the
// page reloads to show it, which drops the undo history, so it asks first when there is something to lose.
import { LANG_KEY, lang, msg } from '../i18n/index.js';
import { byId as $ } from '../ui/dom.js';
import type { App } from './app.js';

function switchLanguage(): void {
  try {
    localStorage.setItem(LANG_KEY, lang === 'ja' ? 'en' : 'ja');
  }
  catch { /* storage blocked: nothing to remember, so the page stays as it is */ }
  location.reload();
}

export function installLanguageSwitch(app: App): void {
  const ask = (): void => {
    if (!app.hasUndo && !app.dirty) {
      switchLanguage();
      return;
    }
    app.bar.ask({ text: msg.app.switchQuestion,
      actions: [{ label: msg.app.switchNow, run: switchLanguage }, { label: msg.common.cancel }] });
  };
  for (const button of $('lang-toggle').querySelectorAll('button')) {
    const current = button.lang === lang;
    button.setAttribute('aria-pressed', String(current));
    if (!current) {
      button.addEventListener('click', ask);
    }
  }
}
