// Greedy word wrap shared by the layout (line counts) and the renderers (the lines themselves),
// so screen and PDF always break names in the same places.

// measure(str) -> width in the same unit as maxWidth. Returns at least one line.
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number,
  maxLines = Infinity): string[] {
  const lines: string[] = [];
  let cur = '';
  for (let word of text.split(/\s+/).filter(Boolean)) {
    while (measure(word) > maxWidth) {
      if (cur) {
        lines.push(cur); cur = '';
      }
      let n = 1;
      while (n < word.length && measure(word.slice(0, n + 1)) <= maxWidth) {
        n++;
      }
      lines.push(word.slice(0, n));
      word = word.slice(n);
    }
    if (!word) {
      continue;
    }
    if (!cur) {
      cur = word;
    }
    else if (measure(cur + ' ' + word) <= maxWidth) {
      cur += ' ' + word;
    }
    else {
      lines.push(cur); cur = word;
    }
  }
  if (cur) {
    lines.push(cur);
  }
  if (!lines.length) {
    lines.push('');
  }
  if (lines.length > maxLines) {
    lines.length = maxLines;
    let last = lines[maxLines - 1];
    while (last && measure(last + '…') > maxWidth) {
      last = last.slice(0, -1).trimEnd();
    }
    lines[maxLines - 1] = last + '…';
  }
  return lines;
}
