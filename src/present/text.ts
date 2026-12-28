// Greedy word wrap shared by the layout (line counts) and the renderers (the lines themselves),
// so screen and PDF always break names in the same places. Japanese is written without spaces, so a run that holds it
// breaks between words and characters instead, keeping punctuation off the wrong end of a line.

type Measure = (s: string) => number;
type Fits = (s: string) => boolean;

// a part of the text that stays on one line when it can; `space` says a space separates it from the one before
interface Piece { text: string; space: boolean }

// kana, CJK ideographs and full-width forms
const JAPANESE = /[\u3000-\u30ff\u31f0-\u31ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef\u{20000}-\u{3ffff}]/u;
// kinsoku: what may not start a line (closing marks, small kana, the long vowel mark) and what may not end one
const NO_START = new Set('、。，．,.・：；:;？！?!）)］]｝}〕〉》」』】’”‐–〜～ー…‥々ゝゞヽヾぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ％%');
const NO_END = new Set('（([［｛{〔〈《「『【‘“￥¥$＄');

const words = new Intl.Segmenter('ja', { granularity: 'word' });
const graphemes = new Intl.Segmenter('ja', { granularity: 'grapheme' });
const split = (by: Intl.Segmenter, s: string): string[] => Array.from(by.segment(s), (x) => x.segment);

const mayBreak = (before: string, after: string): boolean => !NO_END.has(before.at(-1)!) && !NO_START.has(after[0]);

// a run without spaces as the parts a line may break between: the whole run, unless it holds Japanese
function breakable(run: string): string[] {
  if (!JAPANESE.test(run)) {
    return [run];
  }
  const out: string[] = [];
  for (const word of split(words, run)) {
    if (out.length && !mayBreak(out[out.length - 1], word)) {
      out[out.length - 1] += word;
    }
    else {
      out.push(word);
    }
  }
  return out;
}

const piecesOf = (text: string): Piece[] => text.split(/\s+/).filter(Boolean)
  .flatMap((run) => breakable(run).map((part, i) => ({ text: part, space: i === 0 })));

// how many of the characters go on the next line of a word wider than the line: at least one
function cutAt(chars: string[], fits: Fits, japanese: boolean): number {
  let n = 1;
  while (n < chars.length && fits(chars.slice(0, n + 1).join(''))) {
    n++;
  }
  let at = n;
  while (japanese && at > 1 && at < chars.length && !mayBreak(chars[at - 1], chars[at])) {
    at--;
  }
  return at;
}

// cuts off pieces of a word wider than the line; what is left fits
function splitLong(word: string, fits: Fits, lines: string[]): string {
  const chars = split(graphemes, word);
  const japanese = JAPANESE.test(word);
  while (chars.length > 1 && !fits(chars.join(''))) {
    lines.push(chars.splice(0, cutAt(chars, fits, japanese)).join(''));
  }
  return chars.join('');
}

// appends the piece to the current line when it fits, else starts a new line; returns the line now being built
function addPiece(lines: string[], cur: string, piece: Piece, fits: Fits): string {
  if (!cur) {
    return piece.text;
  }
  const joined = cur + (piece.space ? ' ' : '') + piece.text;
  if (fits(joined)) {
    return joined;
  }
  lines.push(cur);
  return piece.text;
}

// keeps the first maxLines lines, the last one ending in an ellipsis that still fits
function truncate(lines: string[], maxLines: number, fits: Fits): void {
  lines.length = maxLines;
  const chars = split(graphemes, lines[maxLines - 1]);
  while (chars.length && !fits(chars.join('') + '…')) {
    chars.pop();
  }
  lines[maxLines - 1] = chars.join('').trimEnd() + '…';
}

// measure(str) -> width in the same unit as maxWidth. Returns at least one line.
export function wrapText(text: string, maxWidth: number, measure: Measure, maxLines = Infinity): string[] {
  const lines: string[] = [];
  const fits: Fits = (s) => measure(s) <= maxWidth;
  let cur = '';
  for (const piece of piecesOf(text)) {
    let part = piece.text;
    if (!fits(part)) {
      if (cur) {
        lines.push(cur);
        cur = '';
      }
      part = splitLong(part, fits, lines);
    }
    cur = addPiece(lines, cur, { text: part, space: piece.space }, fits);
  }
  if (cur || !lines.length) {
    lines.push(cur);
  }
  if (lines.length > maxLines) {
    truncate(lines, maxLines, fits);
  }
  return lines;
}
