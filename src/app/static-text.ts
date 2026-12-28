// The text of index.html, from the dictionary. An element with data-t="key" takes that entry: its text goes into the
// element's .label span where it has one (an icon button), else into the element itself.
import { LANGUAGES, lang, msg } from '../i18n/index.js';
import type { PageText } from '../i18n/en/page.js';

function fill(el: Element, { text, title, label }: PageText): void {
  if (text !== undefined) {
    (el.querySelector('.label') ?? el).textContent = text;
  }
  if (title !== undefined) {
    el.setAttribute('title', title);
  }
  if (label !== undefined) {
    el.setAttribute('aria-label', label);
  }
}

export function showStaticText(): void {
  const entries: Record<string, PageText> = msg.page;
  document.documentElement.lang = LANGUAGES.find((l) => l.id === lang)!.tag;
  for (const el of document.querySelectorAll<HTMLElement>('[data-t]')) {
    fill(el, entries[el.dataset['t'] ?? ''] ?? {});
  }
}
