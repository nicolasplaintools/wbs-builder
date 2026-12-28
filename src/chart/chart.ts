// SVG chart: one transform on a root group for zoom/pan, nodes re-rendered by keyed diffing. Pointer and key input
// is in chart-input.ts.
import { codes } from '../model/numbering.js';
import { progressOf } from '../model/calc/progress.js';
import { rollup } from '../model/calc/rollup.js';
import { node, type Tree } from '../model/tree.js';
import { layout, type LayoutResult, type Placed } from '../layout/layout.js';
import { div, el } from './svg-dom.js';
import { nodeInfo, nodeSignature, type Drawable, type NodeState } from './render/node-info.js';
import { ariaFor, chartLabel } from './render/node-aria.js';
import { NodeDrawer } from './render/node-drawer.js';
import { ChartInput } from './input/chart-input.js';
import { EdgeSync } from './render/edge-sync.js';
import type { ChartOptions, Preview } from './chart-types.js';
import { fit, reveal, zoomAt, type Size, type Viewport } from './viewport.js';
import { PROG } from '../model/vocab.js';
import { exposure } from '../model/calc/risk.js';

interface NodeView { g: SVGGElement; sig: string }
interface NodeData {
  totals: ReturnType<typeof rollup>;
  code: ReturnType<typeof codes>;
  progress: ReturnType<typeof progressOf> | null;
  risk: ReturnType<typeof exposure>;
}
type Rect = { x: number; y: number; w: number; h: number };

class ChartView {
  readonly svg = el('svg', { class: 'chart', tabindex: '0', role: 'tree', 'aria-label': chartLabel() });
  private readonly world = el('g');
  private readonly edgeLayer = el('g');
  private readonly nodeLayer = el('g');
  private readonly previewLayer = el('g', { 'pointer-events': 'none' });
  private readonly indicatorLayer = el('g', { 'pointer-events': 'none' });
  private readonly edges = new EdgeSync(this.edgeLayer);
  private readonly nodeViews = new Map<string, NodeView>();
  private readonly listeners = new Set<() => void>();
  private readonly input: ChartInput;
  private readonly measureText: ((s: string) => number) | undefined;
  private tree: Tree | null = null;
  private options = { showActivities: true };
  private result: LayoutResult | null = null;
  private selectedId: string | null = null;
  private viewRoot: string | null = null; // show only this node's subtree; null shows the whole chart
  private cutNode: string | null = null; // node waiting to be pasted (dimmed)
  private dragId: string | null = null; // node being dragged (dimmed)
  private wasTouched = false; // the user has panned or zoomed since the last fit
  private vp: Viewport = { scale: 1, tx: 0, ty: 0 };

  constructor(container: HTMLElement, private readonly callbacks: ChartOptions) {
    this.measureText = callbacks.measureText;
    const { ghost, tip } = this.mount(container);
    this.input = this.createInput(ghost, tip);
    new ResizeObserver(() => callbacks.onViewport?.(this.vp)).observe(this.svg);
    this.applyViewport(this.vp);
  }

  // the layers inside the svg, and the two floating elements a drag shows
  private mount(container: HTMLElement): { ghost: HTMLElement; tip: HTMLElement } {
    this.world.append(this.edgeLayer, this.nodeLayer, this.previewLayer, this.indicatorLayer);
    this.svg.append(this.world);
    const ghost = div('drag-ghost');
    const tip = div('drag-tip');
    container.append(this.svg, ghost, tip);
    return { ghost, tip };
  }

  // pointer, wheel and key input, with what it may read and change here
  private createInput(ghost: HTMLElement, tip: HTMLElement): ChartInput {
    const { callbacks } = this;
    return new ChartInput({
      svg: this.svg, ghost, tip, indicatorLayer: this.indicatorLayer,
      tree: () => this.tree, result: () => this.result, viewport: () => this.vp,
      applyViewport: (v) => this.applyViewport(v), markTouched: () => {
        this.wasTouched = true;
      },
      size: () => this.size, selected: () => this.selectedId, select: (id, o) => this.select(id, o),
      setDragId: (id) => {
        this.dragId = id;
      },
      refresh: () => this.refresh(), notify: () => this.notify(),
      onToggleCollapse: callbacks.onToggleCollapse, onActivate: callbacks.onActivate,
      onRiskClick: callbacks.onRiskClick, onDrop: callbacks.onDrop,
      onRefused: callbacks.onRefused,
    });
  }

  private notify(): void {
    this.listeners.forEach((fn) => fn());
  }

  private applyViewport(next: Viewport): void {
    this.vp = next;
    this.world.setAttribute('transform', `translate(${next.tx} ${next.ty}) scale(${next.scale})`);
    this.callbacks.onViewport?.(next);
    this.notify();
  }

  // ---- rendering ----

  private nodeViewFor(id: string): NodeView {
    const existing = this.nodeViews.get(id);
    if (existing) {
      return existing;
    }
    const g = el('g', { 'data-id': id, id: `node-${id}`, role: 'treeitem' });
    this.nodeLayer.append(g);
    const view = { g, sig: '' };
    this.nodeViews.set(id, view);
    return view;
  }

  // a placed node with its facts, and what the chart's state adds to its look
  private describeNode(t: Tree, res: LayoutResult, p: Placed, data: NodeData): { d: Drawable; state: NodeState } {
    const n = node(t, p.id);
    const info = nodeInfo(t, n, { code: data.code.get(p.id)!, roll: data.totals.get(p.id)!,
      progress: data.progress?.get(p.id), risk: data.risk.get(p.id), showActivities: this.options.showActivities });
    const d: Drawable = { p, n, info };
    const state: NodeState = { aria: ariaFor(t, res, d), selected: p.id === this.selectedId,
      dim: p.id === this.cutNode || p.id === this.dragId };
    return { d, state };
  }

  // redraw a node only when something it shows has changed
  private syncNode(d: Drawable, state: NodeState): void {
    const view = this.nodeViewFor(d.p.id);
    const sig = nodeSignature(d, state);
    if (view.sig === sig) {
      return;
    }
    view.sig = sig;
    this.setGroupAttributes(view.g, d.p, state);
    new NodeDrawer(view.g, d, this.measureText).draw();
  }

  // where the node's group sits, how it is styled and what a screen reader hears
  private setGroupAttributes(g: SVGGElement, p: Placed, { aria, selected, dim }: NodeState): void {
    g.setAttribute('transform', `translate(${p.x} ${p.y})`);
    g.setAttribute('class', `node k-${p.kind}${selected ? ' sel' : ''}${dim ? ' dim' : ''}`);
    g.setAttribute('aria-selected', String(selected));
    g.removeAttribute('aria-expanded');
    for (const [k, v] of Object.entries(aria)) {
      g.setAttribute(k, String(v));
    }
  }

  private syncNodes(t: Tree, res: LayoutResult): void {
    const progress = t.view === PROG ? progressOf(t) : null;
    const data: NodeData = { totals: rollup(t), code: codes(t), progress, risk: exposure(t) };
    for (const p of res.nodes.values()) {
      const { d, state } = this.describeNode(t, res, p, data);
      this.syncNode(d, state);
    }
    this.removeStaleNodes(res);
  }

  private removeStaleNodes(res: LayoutResult): void {
    for (const [id, view] of this.nodeViews) {
      if (!res.nodes.has(id)) {
        view.g.remove();
        this.nodeViews.delete(id);
      }
    }
  }

  refresh(): void {
    const { tree } = this;
    if (!tree) {
      return;
    }
    this.result = layout(tree, { rootId: this.viewRoot && tree.nodes[this.viewRoot] ? this.viewRoot : tree.rootId,
      showActivities: this.options.showActivities, measureText: this.measureText });
    this.syncNodes(tree, this.result);
    this.edges.sync(this.result.edges);
    this.notify();
  }

  // every node again, for when a font has arrived and names wrap differently
  redraw(): void {
    for (const view of this.nodeViews.values()) {
      view.sig = '';
    }
    this.refresh();
  }

  private setSelected(id: string | null): void {
    this.selectedId = id;
    if (id) {
      this.svg.setAttribute('aria-activedescendant', `node-${id}`);
    }
    else {
      this.svg.removeAttribute('aria-activedescendant');
    }
  }

  // ---- public api ----

  setTree(t: Tree, o = this.options): void {
    this.tree = t;
    this.options = o;
    this.forgetMissingNodes(t);
    this.refresh();
  }

  // a selected or cut node that the tree no longer has
  private forgetMissingNodes(t: Tree): void {
    if (this.selectedId && !t.nodes[this.selectedId]) {
      this.setSelected(null);
    }
    if (this.cutNode && !t.nodes[this.cutNode]) {
      this.cutNode = null;
    }
  }

  // show one branch alone (null: everything); true when the view changed
  setViewRoot(id: string | null): boolean {
    if (id === this.viewRoot) {
      return false;
    }
    this.viewRoot = id;
    this.refresh();
    return true;
  }

  get viewport(): Viewport {
    return this.vp;
  }

  setViewport(next: Viewport): void {
    this.wasTouched = true;
    this.applyViewport(next);
  }

  get bounds(): { width: number; height: number } {
    return this.result ?? { width: 0, height: 0 };
  }

  get layout(): LayoutResult | null {
    return this.result;
  }

  fit(): void {
    if (this.result) {
      this.wasTouched = false;
      this.applyViewport(fit(this.result, this.size));
    }
  }

  get touched(): boolean {
    return this.wasTouched;
  }

  zoomBy(factor: number): void {
    this.wasTouched = true;
    const s = this.size;
    this.applyViewport(zoomAt(this.vp, factor, s.w / 2, s.h / 2));
  }

  zoomTo(scale: number): void {
    this.zoomBy(scale / this.vp.scale);
  }

  select(id: string | null, { scrollIntoView = true }: { scrollIntoView?: boolean } = {}): void {
    this.setSelected(id);
    this.refresh();
    if (id && scrollIntoView && this.result?.nodes.has(id)) {
      this.applyViewport(reveal(this.vp, this.result.nodes.get(id)!, this.size));
    }
    this.callbacks.onSelect?.(id);
  }

  // pans the least needed to bring a node into view (the canvas just got narrower, for one)
  reveal(id: string): void {
    const p = this.result?.nodes.get(id);
    if (p) {
      this.applyViewport(reveal(this.vp, p, this.size));
    }
  }

  get selected(): string | null {
    return this.selectedId;
  }

  // sheet grid of the print panel: { tiles: [{ x, y, w, h, label }], dx, dy } in chart pixels, or null
  setPreview(preview: Preview | null): void {
    this.previewLayer.replaceChildren();
    if (!preview) {
      return;
    }
    const g = el('g', { transform: `translate(${preview.dx} ${preview.dy})` });
    for (const t of preview.tiles) {
      g.append(el('rect', { class: 'preview-tile', x: t.x, y: t.y, width: t.w, height: t.h }));
      g.append(el('text', { class: 'preview-label', x: t.x + 14, y: t.y + 34 }, t.label));
    }
    this.previewLayer.append(g);
  }

  // the node waiting to be pasted after Cut, shown dimmed
  setCut(id: string | null): void {
    this.cutNode = id;
    this.refresh();
  }

  get cutId(): string | null {
    return this.cutNode;
  }

  get dragging(): boolean {
    return this.input.dragging;
  }

  get justDragged(): boolean {
    return this.input.justDragged;
  }

  // called after every refresh and viewport change (the node panel follows the selection)
  subscribe(fn: () => void): () => boolean {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  // node rectangle in container pixels, or null if the node is not currently drawn
  screenRect(id: string): Rect | null {
    const p = this.result?.nodes.get(id);
    const { vp } = this;
    return p ? { x: p.x * vp.scale + vp.tx, y: p.y * vp.scale + vp.ty, w: p.w * vp.scale, h: p.h * vp.scale } : null;
  }

  get size(): Size {
    const r = this.svg.getBoundingClientRect();
    return { w: r.width, h: r.height };
  }

  focus(): void {
    this.svg.focus({ preventScroll: true });
  }
}

export type Chart = ChartView;

export const createChart = (container: HTMLElement, options: ChartOptions = {}): Chart =>
  new ChartView(container, options);
