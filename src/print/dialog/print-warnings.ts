// What the print panel warns about: text too small to read, very many sheets, and characters the PDF cannot draw.
import { LARGE_SHEETS, MIN_TEXT_PT, type Plan } from '../engine/tiling.js';
import { h } from '../../ui/dom.js';
import { msg } from '../../i18n/index.js';

const warning = (text: string): HTMLElement => h('p', { class: 'warn' }, text);

// `sheetsWide` is the narrowest fit that stays readable (null: none does); choosing it calls `fit`
export function tooSmallWarning(pl: Plan, sheetsWide: number | null, fit: (n: number) => void): HTMLElement {
  const warn = warning(msg.print.tooSmall(pl.minTextPt.toFixed(1).replace('.', msg.common.decimal), MIN_TEXT_PT));
  if (sheetsWide) {
    const b = h('button', { type: 'button' }, msg.print.fitSheets(sheetsWide));
    b.addEventListener('click', () => fit(sheetsWide));
    warn.append(msg.print.moreSheets, b);
  }
  else {
    warn.append(msg.print.largerPaper);
  }
  return warn;
}

export function manySheetsWarnings(count: number): HTMLElement[] {
  return count > LARGE_SHEETS
    ? [warning(msg.print.manySheets(count))]
    : [];
}

export function glyphWarnings(bad: string[]): HTMLElement[] {
  return bad.length
    ? [warning(msg.print.missingGlyphs(bad.length, bad.slice(0, 3), bad.length > 3))]
    : [];
}
