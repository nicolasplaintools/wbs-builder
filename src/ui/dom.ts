// Tiny typed element builder shared by the panels.
export type Attrs = Record<string, string | number | undefined>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {},
  ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined) {
      e.setAttribute(k, String(v));
    }
  }
  e.append(...kids);
  return e;
}

// Escape that is meant for the page: while an input method is composing (Japanese input), it only drops the conversion
export const isEscape = (e: KeyboardEvent): boolean => e.key === 'Escape' && !e.isComposing;

// the ids the code looks up: those of index.html, and the one the settings panel creates. A misspelt id is a compile
// error; tests/dom-ids.test.ts checks that each one exists.
export type DomId = 'ai-prompt' | 'ai-schema' | 'canvas' | 'collapse'
  | 'dirty' | 'expand' | 'file' | 'fit' | 'levels' | 'menu-toggle' | 'message'
  | 'more' | 'new' | 'node' | 'open' | 'print' | 'progress-summary' | 'redo' | 'risks' | 'risks-toggle' | 'save'
  | 'saved'
  | 'settings' | 'show-activities'
  | 'side' | 'tab-banner' | 'team' | 'team-toggle' | 'theme-toggle' | 'lang-toggle' | 'undo' | 'use-tab' | 'view-plan'
  | 'view-progress' | 'zoom-in'
  | 'zoom-out' | 'zoom-reset';

export const byId = <T extends HTMLElement = HTMLElement>(id: DomId): T => document.getElementById(id) as T;
