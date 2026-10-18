// Code of accounts: project 1, elements 1.1 / 1.1.1, activities 1.1.2-A1.
import { node } from './tree.js';

export function codes(tree) {
  const out = new Map();
  const walk = (id, code) => {
    out.set(id, code);
    const n = node(tree, id);
    if (n.type !== 'element') return;
    n.children.forEach((c, i) => {
      walk(c, node(tree, c).type === 'activity' ? `${code}-A${i + 1}` : `${code}.${i + 1}`);
    });
  };
  walk(tree.rootId, '1');
  return out;
}
