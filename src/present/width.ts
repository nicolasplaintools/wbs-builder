// How wide a short piece of small text is, without a page to measure it on: Japanese and other full-width characters
// take nearly the whole font size, the rest (Latin letters, tabular figures) a little over half of it.
export const NARROW_PX = 6.4; // approx. glyph width of 11.5 px tabular figures
const WIDE_PX = 11.5;
const WIDE = /[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7a3\uf900-\ufaff\uff00-\uff60]/u;

export const estimateWidth = (s: string): number =>
  [...s].reduce((sum, ch) => sum + (WIDE.test(ch) ? WIDE_PX : NARROW_PX), 0);
