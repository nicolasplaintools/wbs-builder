// The chart's edges as SVG paths: one per parent-child link, redrawn only when its route changed.
import type { Edge } from '../../layout/layout.js';
import { el } from '../svg-dom.js';

export class EdgeSync {
  private readonly views = new Map<string, { path: SVGPathElement; sig: string }>();

  constructor(private readonly layer: SVGGElement) {}

  sync(edges: Edge[]): void {
    const live = new Set<string>();
    for (const e of edges) {
      const key = `${e.from}>${e.to}`;
      live.add(key);
      this.draw(key, 'M' + e.points.map((q) => q.join(' ')).join(' L'));
    }
    for (const [key, view] of this.views) {
      if (!live.has(key)) {
        view.path.remove();
        this.views.delete(key);
      }
    }
  }

  private draw(key: string, d: string): void {
    let view = this.views.get(key);
    if (!view) {
      view = { path: el('path', { class: 'edge' }), sig: '' };
      this.layer.append(view.path);
      this.views.set(key, view);
    }
    if (view.sig !== d) {
      view.sig = d;
      view.path.setAttribute('d', d);
    }
  }
}
