// What the print panel warns about: text too small to read, very many sheets, and characters the PDF cannot draw.
import { LARGE_SHEETS, MIN_TEXT_PT, type Plan } from '../engine/tiling.js';
import { h } from '../../ui/dom.js';

const warning = (text: string): HTMLElement => h('p', { class: 'warn' }, text);

// `sheetsWide` is the narrowest fit that stays readable (null: none does); choosing it calls `fit`
export function tooSmallWarning(pl: Plan, sheetsWide: number | null, fit: (n: number) => void): HTMLElement {
  const warn = warning(`Text would print at ${pl.minTextPt.toFixed(1)} pt, under the ${MIN_TEXT_PT} pt minimum. `);
  if (sheetsWide) {
    const b = h('button', { type: 'button' }, `Fit to ${sheetsWide} sheets wide`);
    b.addEventListener('click', () => fit(sheetsWide));
    warn.append('More sheets keep it readable: ', b);
  }
  else {
    warn.append('Use a larger paper, or print one branch.');
  }
  return warn;
}

export function manySheetsWarnings(count: number): HTMLElement[] {
  return count > LARGE_SHEETS
    ? [warning(`This will create ${count} sheets, which takes a while and makes a large file. `
      + 'Use fewer sheets wide, a lower scale or one branch to get fewer; you can cancel while it runs.')]
    : [];
}

export function glyphWarnings(bad: string[]): HTMLElement[] {
  return bad.length
    ? [warning(
      `${bad.length} name${bad.length === 1 ? '' : 's'} (${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ', …' : ''})`
      + ' use characters the PDF fonts do not have; they would print as blanks.')]
    : [];
}
