// The words of the user interface, in the language in use. Read `msg` where the text is made, never at module level,
// so that the language can be set before anything is shown.
import { en, type Messages } from './en/index.js';
import { ja } from './ja/index.js';

export type { Messages };
export type Lang = 'en' | 'ja';

export const LANG_KEY = 'wbs-builder-lang'; // the choice made in the toolbar, kept in this browser
const WORDS: Record<Lang, Messages> = { en, ja };

// the chosen language, else the browser's; English where there is no page (the tests and scripts)
function preferred(): Lang {
  if (typeof document === 'undefined') {
    return 'en';
  }
  let chosen: string | null = null;
  try {
    chosen = localStorage.getItem(LANG_KEY);
  }
  catch { /* storage blocked: follow the browser */ }
  if (chosen === 'en' || chosen === 'ja') {
    return chosen;
  }
  return navigator.language.startsWith('ja') ? 'ja' : 'en';
}

export let lang: Lang = 'en';
export let msg: Messages = en;

export function setLang(to: Lang): void {
  lang = to;
  msg = WORDS[to];
}
setLang(preferred());

// whether a node still has the name it was given when it was added, in whichever language that was
export const isDefaultElementName = (name: string): boolean =>
  Object.values(WORDS).some((w) => w.defaults.element === name);
