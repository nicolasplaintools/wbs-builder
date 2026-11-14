// Code of accounts: project 1, elements 1.1 / 1.1.1, activities 1.1.2-A1.
import { node, type Tree } from './tree.js';
import { ACT, ELEM } from './vocab.js';

export function codes(tree: Tree): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (id: string, code: string) => {
    out.set(id, code);
    const n = node(tree, id);
    if (n.type !== ELEM) {
      return;
    }
    n.children.forEach((c, i) => {
      walk(c, node(tree, c).type === ACT ? `${code}-A${i + 1}` : `${code}.${i + 1}`);
    });
  };
  walk(tree.rootId, '1');
  return out;
}
