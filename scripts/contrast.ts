// Checks WCAG contrast of the theme tokens in src/styles.css (4.5:1 for text).
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const lum = (hex: string): number => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string): number => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};
const tokens = (block: string): Record<string,
  string> => Object.fromEntries([...block.matchAll(/--([\w-]+): ?(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2]]));
const light = tokens(/:root\s*\{[^}]*\}/.exec(css)![0]);
const dark = tokens(/:root\[data-theme="dark"\]\s*\{[^}]*\}/.exec(css)![0]);
const pairs: [string, string][] = [['ink', 'canvas'], ['ink', 'node'], ['muted', 'canvas'], ['muted', 'node'],
  ['accent', 'canvas'], ['accent', 'node'], ['accent', 'accent-tint'], ['ink', 'accent-tint'], ['danger', 'canvas'],
  ['ink', 'activity'], ['muted', 'activity'], ['ink', 'root-fill'], ['muted', 'root-fill'],
  ['ink', 'pkg'], ['muted', 'pkg'], ['ink', 'pkg-sel'], ['muted', 'pkg-sel'], ['ink', 'activity-sel'],
  ['muted', 'activity-sel'], ['accent', 'pkg'], ['accent', 'activity'], ['danger', 'node'], ['on-over', 'over'],
  ['ink', 'risk-low'], ['ink', 'risk-medium'],
  ['ink', 'risk-high'], ['pea-ink', 'pkg'], ['pea-ink', 'node'], ['node', 'pea-ink'], ['pea-ink', 'activity']];
let bad = 0;
for (const [name, t] of [['light', light], ['dark', dark]] as [string, Record<string, string>][]) {
  for (const [f, b] of pairs) {
    const r = ratio(t[f], t[b]);
    const ok = r >= 4.5;
    if (!ok) {
      bad++;
    }
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${f} on ${b}: ${r.toFixed(2)}`);
  }
}
process.exit(bad ? 1 : 0);
