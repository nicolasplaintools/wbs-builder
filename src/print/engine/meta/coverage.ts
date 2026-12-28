// What each embedded font can draw, read from its own glyph table (never guessed from the Unicode script), and how a
// text is shared between a Latin font and the Japanese one, character by character, as the screen does.
import { GLYPHS } from './glyphs.js';

export type Ranges = [number, number][];
export interface Run { text: string; japanese: boolean }

const covers = (ranges: Ranges, cp: number): boolean => {
  let lo = 0;
  let hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cp < ranges[mid][0]) {
      hi = mid - 1;
    }
    else if (cp > ranges[mid][1]) {
      lo = mid + 1;
    }
    else {
      return true;
    }
  }
  return false;
};

const fallsBack = (cp: number, latin: Ranges): boolean => !covers(latin, cp) && covers(GLYPHS.japanese, cp);

// neither the Latin font nor the Japanese one has some character of the text
export const missing = (text: string, latin: Ranges): boolean => [...text].some((ch) => {
  const cp = ch.codePointAt(0)!;
  return cp >= 32 && !covers(latin, cp) && !covers(GLYPHS.japanese, cp);
});

// whether the Japanese font is needed to draw the text
export const needsJapanese = (text: string): boolean =>
  [...text].some((ch) => fallsBack(ch.codePointAt(0)!, GLYPHS.node));

// the text cut where the font changes
export function fontRuns(text: string, latin: Ranges): Run[] {
  const runs: Run[] = [];
  for (const ch of text) {
    const japanese = fallsBack(ch.codePointAt(0)!, latin);
    const last = runs.at(-1);
    if (last && last.japanese === japanese) {
      last.text += ch;
    }
    else {
      runs.push({ text: ch, japanese });
    }
  }
  return runs;
}
