// Small print helpers that the page needs before the (lazy) PDF module is loaded.
import { codes } from '../../../model/numbering.js';
import { node, parentOf, type Tree, type View } from '../../../model/tree.js';
import { GLYPHS } from './glyphs.js';
import { ELEM, PLAN, PROG } from '../../../model/vocab.js';

const pad2 = (v: number): string => String(v).padStart(2, '0');

export const isoDate = (d = new Date()): string =>
  [d.getFullYear(), pad2(d.getMonth() + 1), pad2(d.getDate())].join('-');

const MAX_BASE = 80; // characters of the project name kept in the file name

// removes the characters of `set` from the ends of s (the start only, the end only, or both)
function trimSet(s: string, set: string, ends: 'start' | 'end' | 'both' = 'both'): string {
  let a = 0;
  let b = s.length;
  while (ends !== 'end' && a < b && set.includes(s[a])) {
    a++;
  }
  while (ends !== 'start' && b > a && set.includes(s[b - 1])) {
    b--;
  }
  return s.slice(a, b);
}

// <project>-wbs-<yyyy-mm-dd>.pdf, and -progress before the extension for a Progress print
export const pdfFileName = (projectName: string, date = new Date(), view: View = PLAN): string => {
  const safe = trimSet(projectName.trim().replace(/[^\p{L}\p{N}._-]+/gu, '-'), '-.');
  const base = trimSet(safe.slice(0, MAX_BASE), '-', 'end');
  const stem = base ? `${base}-wbs` : 'wbs';
  return `${stem}-${isoDate(date)}${view === PROG ? '-progress' : ''}.pdf`;
};

// sheet header: the project name, or for a branch "1.1 Back end, in 1 Project Alpha › 1.1 Back end"
export function printHeading(tree: Tree, rootId: string): string {
  const code = codes(tree);
  const label = (id: string) => `${code.get(id)} ${node(tree, id).name}`;
  if (rootId === tree.rootId) {
    return node(tree, rootId).name;
  }
  const path: string[] = [];
  for (let p = parentOf(tree, rootId); p; p = parentOf(tree, p)) {
    path.unshift(label(p));
  }
  return `${label(rootId)}, in ${path.join(' › ')}`;
}

// A name is flagged when a character is missing from the font that will draw it, read from that font's own glyph table
// (never guessed from the Unicode script): node text uses Plex Sans Condensed, the sheet header Plex Sans SemiBold.
const covers = (ranges: [number, number][], cp: number): boolean => {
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
const missing = (text: string, ranges: [number, number][]): boolean => [...text].some((ch) => ch.codePointAt(0)! >= 32
  && !covers(ranges, ch.codePointAt(0)!));

// the names in the subtree that the node font cannot draw
function missingBelow(tree: Tree, rootId: string): string[] {
  const out: string[] = [];
  const walk = (id: string): void => {
    const n = node(tree, id);
    if (missing(n.name, GLYPHS.node)) {
      out.push(n.name);
    }
    if (n.type === ELEM) {
      n.children.forEach(walk);
    }
  };
  walk(rootId);
  return out;
}

// the names on the path to the root that the header font cannot draw: the header spells these
function missingInHeader(tree: Tree, rootId: string): string[] {
  const out: string[] = [];
  for (let p: string | null = rootId; p; p = parentOf(tree, p)) {
    if (missing(node(tree, p).name, GLYPHS.title)) {
      out.push(node(tree, p).name);
    }
  }
  return out;
}

export function unsupportedNames(tree: Tree, rootId = tree.rootId): string[] {
  return [...new Set([...missingBelow(tree, rootId), ...missingInHeader(tree, rootId)])];
}
