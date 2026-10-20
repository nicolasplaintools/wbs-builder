// Small print helpers that the page needs before the (lazy) PDF module is loaded.
import { codes } from '../model/numbering.js';
import { node, parentOf } from '../model/tree.js';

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

// v1 embeds Latin fonts only: names outside Latin scripts would print with missing glyphs
const SUPPORTED = /[^\u0000-ɏ -⁯₠-⃏]/u;
export function unsupportedNames(tree, rootId = tree.rootId) {
  const out = [];
  const walk = (id) => {
    const n = node(tree, id);
    if (SUPPORTED.test(n.name)) out.push(n.name);
    if (n.type === 'element') n.children.forEach(walk);
  };
  walk(rootId);
  return out;
}
