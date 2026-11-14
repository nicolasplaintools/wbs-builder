// Greedy word wrap shared by the layout (line counts) and the renderers (the lines themselves),
// so screen and PDF always break names in the same places.

type Measure = (s: string) => number;

// cuts off pieces of a word wider than the line; what is left fits
function splitLong(word: string, maxWidth: number, measure: Measure, lines: string[]): string {
  let rest = word;
  while (measure(rest) > maxWidth) {
    let n = 1;
    while (n < rest.length && measure(rest.slice(0, n + 1)) <= maxWidth) {
      n++;
    }
    lines.push(rest.slice(0, n));
    rest = rest.slice(n);
  }
  return rest;
}

// appends the word to the current line when it fits, else starts a new line; returns the line now being built
function addWord(lines: string[], cur: string, word: string, fits: (s: string) => boolean): string {
  if (!cur) {
    return word;
  }
  if (fits(cur + ' ' + word)) {
    return cur + ' ' + word;
  }
  lines.push(cur);
  return word;
}

// keeps the first maxLines lines, the last one ending in an ellipsis that still fits
function truncate(lines: string[], maxLines: number, maxWidth: number, measure: Measure): void {
  lines.length = maxLines;
  let last = lines[maxLines - 1];
  while (last && measure(last + '…') > maxWidth) {
    last = last.slice(0, -1).trimEnd();
  }
  lines[maxLines - 1] = last + '…';
}

// measure(str) -> width in the same unit as maxWidth. Returns at least one line.
export function wrapText(text: string, maxWidth: number, measure: Measure, maxLines = Infinity): string[] {
  const lines: string[] = [];
  const fits = (s: string): boolean => measure(s) <= maxWidth;
  let cur = '';
  for (const raw of text.split(/\s+/).filter(Boolean)) {
    let word = raw;
    if (measure(word) > maxWidth) {
      if (cur) {
        lines.push(cur);
        cur = '';
      }
      word = splitLong(word, maxWidth, measure, lines);
    }
    if (word) {
      cur = addWord(lines, cur, word, fits);
    }
  }
  if (cur || !lines.length) {
    lines.push(cur);
  }
  if (lines.length > maxLines) {
    truncate(lines, maxLines, maxWidth, measure);
  }
  return lines;
}
