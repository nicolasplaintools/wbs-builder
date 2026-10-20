// Small print helpers that the page needs before the (lazy) PDF module is loaded.
import { codes } from '../model/numbering.js';
import { node, parentOf } from '../model/tree.js';
import { GLYPHS } from './glyphs.js';

export const isoDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// <project>-wbs-<yyyy-mm-dd>.pdf
export const pdfFileName = (projectName, date = new Date()) => {
  const base = projectName.trim().replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 80).replace(/-+$/, '');
  return `${base ? `${base}-wbs` : 'wbs'}-${isoDate(date)}.pdf`;
};

// sheet header: the project name, or for a branch "1.1 Back end, in 1 Project Alpha › 1.1 Back end"
export function printHeading(tree, rootId) {
  const code = codes(tree);
  const label = (id) => `${code.get(id)} ${node(tree, id).name}`;
  if (rootId === tree.rootId) return node(tree, rootId).name;
  const path = [];
  for (let p = parentOf(tree, rootId); p; p = parentOf(tree, p)) path.unshift(label(p));
  return `${label(rootId)}, in ${path.join(' › ')}`;
}

// A name is flagged when a character is missing from the font that will draw it, read from that font's own glyph table
// (never guessed from the Unicode script): node text uses Plex Sans Condensed, the sheet header Plex Sans SemiBold.
const covers = (ranges, cp) => {
  let lo = 0;
  let hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cp < ranges[mid][0]) hi = mid - 1;
    else if (cp > ranges[mid][1]) lo = mid + 1;
    else return true;
  }
  return false;
};
const missing = (text, ranges) => [...text].some((ch) => ch.codePointAt(0) >= 32 && !covers(ranges, ch.codePointAt(0)));

export function unsupportedNames(tree, rootId = tree.rootId) {
  const out = [];
  const flag = (n) => { if (!out.includes(n.name)) out.push(n.name); };
  const walk = (id) => {
    const n = node(tree, id);
    if (missing(n.name, GLYPHS.node)) flag(n);
    if (n.type === 'element') n.children.forEach(walk);
  };
  walk(rootId);
  for (let p = rootId; p; p = parentOf(tree, p)) if (missing(node(tree, p).name, GLYPHS.title)) flag(node(tree, p)); // the header spells these
  return out;
}
