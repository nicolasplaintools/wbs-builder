// Small print helpers that the page needs before the (lazy) PDF module is loaded.
import { codes } from '../model/numbering.js';
import { node, parentOf, type Tree, type View, type WbsNode } from '../model/tree.js';
import { GLYPHS } from './glyphs.js';
import { ELEM, PLAN, PROG } from '../model/vocab.js';

export const isoDate = (d = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// <project>-wbs-<yyyy-mm-dd>.pdf, and -progress before the extension for a Progress print
export const pdfFileName = (projectName: string, date = new Date(), view: View = PLAN): string => {
  const base = projectName.trim().replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0,
    80).replace(/-+$/, '');
  return `${base ? `${base}-wbs` : 'wbs'}-${isoDate(date)}${view === PROG ? '-progress' : ''}.pdf`;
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

export function unsupportedNames(tree: Tree, rootId = tree.rootId): string[] {
  const out: string[] = [];
  const flag = (n: WbsNode) => {
    if (!out.includes(n.name)) {
      out.push(n.name);
    }
  };
  const walk = (id: string): void => {
    const n = node(tree, id);
    if (missing(n.name, GLYPHS.node)) {
      flag(n);
    }
    if (n.type === ELEM) {
      n.children.forEach(walk);
    }
  };
  walk(rootId);
  for (let p: string | null = rootId; p; p = parentOf(tree, p)) {
    if (missing(node(tree, p).name,
      GLYPHS.title)) {
      flag(node(tree, p));
    }
  } // the header spells these
  return out;
}
