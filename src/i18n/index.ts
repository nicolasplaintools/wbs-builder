// The words of the user interface, in the language in use. Read `msg` where the text is made, never at module level,
// so that the language can be set before anything is shown.
import { en, type Messages } from './en/index.js';
import { es } from './es/index.js';
import { ja } from './ja/index.js';
import { pt } from './pt/index.js';

export type { Messages };
// every language on offer, each named in itself, with the tag the page takes
export const LANGUAGES = [
  { id: 'en', name: 'English', tag: 'en' },
  { id: 'ja', name: '日本語', tag: 'ja' },
  { id: 'es', name: 'Español', tag: 'es' },
  { id: 'pt', name: 'Português', tag: 'pt-BR' }, // Brazilian
] as const;
export type Lang = (typeof LANGUAGES)[number]['id'];

export const LANG_KEY = 'wbs-builder-lang'; // the choice made in the toolbar, kept in this browser
const WORDS: Record<Lang, Messages> = { en, ja, es, pt };

const isLang = (id: unknown): id is Lang => LANGUAGES.some((l) => l.id === id);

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
  if (isLang(chosen)) {
    return chosen;
  }
  const browser = navigator.language.split('-')[0];
  return isLang(browser) ? browser : 'en';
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
