// The chart's edges as SVG paths: one per parent-child link, redrawn only when its route changed.
import type { Edge } from '../layout/layout.js';
import { el } from './chart-node.js';

export function createEdgeSync(layer: SVGGElement): (edges: Edge[]) => void {
  const views = new Map<string, { path: SVGPathElement; sig: string }>();
  return (edges) => {
    const live = new Set<string>();
    for (const e of edges) {
      const key = `${e.from}>${e.to}`;
      live.add(key);
      const d = 'M' + e.points.map((q) => q.join(' ')).join(' L');
      let view = views.get(key);
      if (!view) {
        view = { path: el('path', { class: 'edge' }), sig: '' };
        layer.append(view.path);
        views.set(key, view);
      }
      if (view.sig !== d) {
        view.sig = d;
        view.path.setAttribute('d', d);
      }
    }
    for (const [key, view] of views) {
      if (!live.has(key)) {
        view.path.remove();
        views.delete(key);
      }
    }
  };
}
