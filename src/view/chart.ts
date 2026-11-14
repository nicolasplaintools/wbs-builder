// SVG chart: one transform on a root group for zoom/pan, nodes re-rendered by keyed diffing.
import { codes } from '../model/numbering.js';
import { progressOf } from '../model/progress.js';
import { rollup } from '../model/rollup.js';
import { node, type Tree } from '../model/tree.js';
import { layout, type LayoutResult } from '../layout/layout.js';
import { ariaFor, div, drawNode, el, indicatorShape, nodeInfo, nodeSignature } from './chart-node.js';
import { dropTarget, type DropTarget } from './drop.js';
import { createEdgeSync } from './edge-sync.js';
import type { ChartOptions, DragState, Preview } from './chart-types.js';
import { fit, gestureOf, panBy, reveal, zoomAt, type Size, type Viewport } from './viewport.js';

const DRAG_THRESHOLD = 5; // px a mouse must travel before a press becomes a drag
const LONG_PRESS = 400; // ms a finger must rest on a node to drag it instead of panning

export type Chart = ReturnType<typeof createChart>;

export function createChart(container: HTMLElement,
  { measureText, onSelect, onToggleCollapse, onViewport, onActivate, onDrop, onRefused }: ChartOptions = {}) {
  const svg = el('svg', { class: 'chart', tabindex: '0', role: 'tree', 'aria-label': 'WBS chart' });
  const world = el('g');
  const edgeLayer = el('g');
  const nodeLayer = el('g');
  const previewLayer = el('g', { 'pointer-events': 'none' });
  const indicatorLayer = el('g', { 'pointer-events': 'none' });
  world.append(edgeLayer, nodeLayer, previewLayer, indicatorLayer);
  svg.append(world);
  const ghost = div('drag-ghost');
  const tip = div('drag-tip');
  container.append(svg, ghost, tip);

  let tree: Tree | null = null;
  let options = { showActivities: true };
  let result: LayoutResult | null = null;
  let selected: string | null = null;
  let viewRoot: string | null = null; // show only this node's subtree; null shows the whole chart
  let cutId: string | null = null; // node waiting to be pasted (dimmed)
  let dragId: string | null = null; // node being dragged (dimmed)
  let touched = false; // the user has panned or zoomed since the last fit
  let vp: Viewport = { scale: 1, tx: 0, ty: 0 };
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((fn) => fn());
  const nodeViews = new Map<string, { g: SVGGElement; sig: string }>();
  const syncEdges = createEdgeSync(edgeLayer);

  const size = (): { w: number; h: number } => {
    const r = svg.getBoundingClientRect();
    return { w: r.width, h: r.height };
  };

  function applyViewport(next: Viewport): void {
    vp = next;
    world.setAttribute('transform', `translate(${vp.tx} ${vp.ty}) scale(${vp.scale})`);
    onViewport?.(vp);
    notify();
  }

  // ---- rendering ----

  function nodeViewFor(id: string): { g: SVGGElement; sig: string } {
    const existing = nodeViews.get(id);
    if (existing) {
      return existing;
    }
    const g = el('g', { 'data-id': id, id: `node-${id}`, role: 'treeitem' });
    nodeLayer.append(g);
    const view = { g, sig: '' };
    nodeViews.set(id, view);
    return view;
  }

  // redraw a node only when something it shows has changed
  function syncNodes(t: Tree, res: LayoutResult): void {
    const totals = rollup(t);
    const code = codes(t);
    const progress = t.view === 'progress' ? progressOf(t) : null;
    for (const p of res.nodes.values()) {
      const n = node(t, p.id);
      const info = nodeInfo(t, p, n, code.get(p.id)!, totals.get(p.id)!, progress?.get(p.id), options.showActivities);
      const aria = ariaFor(t, res, p, n, info);
      const dim = p.id === cutId || p.id === dragId;
      const sig = nodeSignature(p, n, info, aria, p.id === selected, dim);
      const view = nodeViewFor(p.id);
      if (view.sig === sig) {
        continue;
      }
      view.sig = sig;
      view.g.setAttribute('transform', `translate(${p.x} ${p.y})`);
      view.g.setAttribute('class', `node k-${p.kind}${p.id === selected ? ' sel' : ''}${dim ? ' dim' : ''}`);
      view.g.setAttribute('aria-selected', String(p.id === selected));
      view.g.removeAttribute('aria-expanded');
      for (const [k, v] of Object.entries(aria)) {
        view.g.setAttribute(k, String(v));
      }
      drawNode(view.g, p, n, info, measureText);
    }
    for (const [id, view] of nodeViews) {
      if (!res.nodes.has(id)) {
        view.g.remove(); nodeViews.delete(id);
      }
    }
  }

  function refresh(): void {
    if (!tree) {
      return;
    }
    result = layout(tree,
      { rootId: viewRoot && tree.nodes[viewRoot] ? viewRoot : tree.rootId, showActivities: options.showActivities,
        measureText });
    syncNodes(tree, result);
    syncEdges(result.edges);
    notify();
  }

  function setSelected(id: string | null): void {
    selected = id;
    if (id) {
      svg.setAttribute('aria-activedescendant', `node-${id}`);
    }
    else {
      svg.removeAttribute('aria-activedescendant');
    }
  }

  // ---- public api ----

  const api = {
    svg,
    setTree(t: Tree, o = options) {
      tree = t;
      options = o;
      if (selected && !t.nodes[selected]) {
        setSelected(null);
      }
      if (cutId && !t.nodes[cutId]) {
        cutId = null;
      }
      refresh();
    },
    refresh,
    // show one branch alone (null: everything); true when the view changed
    setViewRoot(id: string | null): boolean {
      if (id === viewRoot) {
        return false;
      }
      viewRoot = id;
      refresh();
      return true;
    },
    get viewport() {
      return vp;
    },
    setViewport(next: Viewport) {
      touched = true; applyViewport(next);
    },
    get bounds() {
      return result ?? { width: 0, height: 0 };
    },
    get layout(): LayoutResult | null {
      return result;
    },
    fit() {
      if (result) {
        touched = false; applyViewport(fit(result, size()));
      }
    },
    get touched() {
      return touched;
    },
    zoomBy(factor: number) {
      touched = true; const s = size(); applyViewport(zoomAt(vp, factor, s.w / 2, s.h / 2));
    },
    zoomTo(scale: number) {
      this.zoomBy(scale / vp.scale);
    },
    select(id: string | null, { scrollIntoView = true }: { scrollIntoView?: boolean } = {}) {
      setSelected(id);
      refresh();
      if (id && scrollIntoView && result?.nodes.has(id)) {
        applyViewport(reveal(vp, result.nodes.get(id)!, size()));
      }
      onSelect?.(id);
    },
    get selected() {
      return selected;
    },
    // sheet grid of the print panel: { tiles: [{ x, y, w, h, label }], dx, dy } in chart pixels, or null
    setPreview(preview: Preview | null) {
      previewLayer.replaceChildren();
      if (!preview) {
        return;
      }
      const g = el('g', { transform: `translate(${preview.dx} ${preview.dy})` });
      for (const t of preview.tiles) {
        g.append(el('rect', { class: 'preview-tile', x: t.x, y: t.y, width: t.w, height: t.h }));
        g.append(el('text', { class: 'preview-label', x: t.x + 14, y: t.y + 34 }, t.label));
      }
      previewLayer.append(g);
    },
    // the node waiting to be pasted after Cut, shown dimmed
    setCut(id: string | null) {
      cutId = id; refresh();
    },
    get cutId() {
      return cutId;
    },
    get dragging() {
      return !!drag?.active;
    },
    get justDragged() {
      return justDragged;
    },
    // called after every refresh and viewport change (overlays reposition themselves)
    subscribe(fn: () => void) {
      listeners.add(fn); return () => listeners.delete(fn);
    },
    // node rectangle in container pixels, or null if the node is not currently drawn
    screenRect(id: string): { x: number; y: number; w: number; h: number } | null {
      const p = result?.nodes.get(id);
      return p ? { x: p.x * vp.scale + vp.tx, y: p.y * vp.scale + vp.ty, w: p.w * vp.scale, h: p.h * vp.scale } : null;
    },
    get size(): Size {
      return size();
    },
    focus() {
      svg.focus({ preventScroll: true });
    },
  };

  // ---- interaction: wheel, pan, pinch, drag ----

  const local = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = svg.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const toWorld = ([x, y]: [number, number]): [number, number] => [(x - vp.tx) / vp.scale, (y - vp.ty) / vp.scale];

  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    touched = true;
    if (e.ctrlKey || e.metaKey) { // ctrl/cmd + wheel, and trackpad pinch (reported as ctrl+wheel)
      const [x, y] = local(e);
      // a mouse notch reports +-100, a pinch many small deltas: clamp so a notch is about 1.3x
      applyViewport(zoomAt(vp, Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) * 0.006), x, y));
    }
    else { // two-finger scroll pans
      applyViewport(panBy(vp, e.shiftKey ? -e.deltaY : -e.deltaX, e.shiftKey ? 0 : -e.deltaY));
    }
  }, { passive: false });

  const pointers = new Map<string | number, [number, number]>(); // pointers that are panning / pinching
  let last: { mx: number; my: number; d: number } | null = null;
  let moved = false;
  let spaceDown = false;
  // Some setups report a mouse's moves under a different pointerId than its press and release, so all
  // mouse events share one key. The id of the press is kept for pointer capture.
  // While the left button is held after a mouse press, moves with that button down belong to the press, whatever they
  // claim to be.
  let mouseHeld = false;
  const key = (e: PointerEvent): string | number => (e.pointerType === 'mouse'
    || (mouseHeld && e.buttons & 1) ? 'mouse' : e.pointerId);
  let downId = 0;
  const capture = (id: number): void => {
    try {
      svg.setPointerCapture(id);
    }
    catch {
      /* the pointer is gone: nothing to capture */
    }
  };
  let justDragged = false; // a drag has just ended: the node's menu stays away until the next press
  let drag: DragState | null = null;

  const gesture = () => gestureOf([...pointers.values()]);

  function startPan(e: PointerEvent): void {
    pointers.set(key(e), local(e));
    capture(e.pointerType === 'mouse' ? downId : e.pointerId);
    last = gesture();
    svg.classList.add('panning');
  }

  // -- node dragging --

  function drawIndicator(target: DropTarget | null | undefined): void {
    indicatorLayer.replaceChildren(...(target ? [indicatorShape(target)] : []));
  }

  function updateDrag(): void {
    if (!drag) {
      return;
    }
    const [lx, ly] = drag.pos;
    ghost.style.transform = `translate(${lx + 14}px, ${ly + 14}px)`;
    drag.target = dropTarget(tree!, result!, drag.id, ...toWorld(drag.pos));
    drawIndicator(drag.target);
    const refused = drag.target && !drag.target.ok;
    tip.hidden = !refused;
    if (refused) {
      tip.textContent = drag.target!.reason ?? '';
      tip.style.transform = `translate(${lx + 14}px, ${ly + 44}px)`;
    }
  }

  // while dragging near an edge the chart scrolls on its own, so far-away targets stay reachable
  function autoPan(): void {
    if (!drag?.active) {
      return;
    }
    const { w, h } = size();
    const [x, y] = drag.pos;
    const edge = 48;
    const dx = x < edge ? 12 : x > w - edge ? -12 : 0;
    const dy = y < edge ? 12 : y > h - edge ? -12 : 0;
    if (dx || dy) {
      applyViewport(panBy(vp, dx, dy)); updateDrag();
    }
    drag.raf = requestAnimationFrame(autoPan);
  }

  function activateDrag(): void {
    if (!drag || drag.active) {
      return;
    }
    if (drag.id === tree!.rootId) {
      drag = null; return;
    } // the project root cannot move
    drag.active = true;
    capture(downId);
    dragId = drag.id;
    moved = true;
    api.select(drag.id, { scrollIntoView: false });
    ghost.textContent = node(tree!, drag.id).name;
    ghost.hidden = false;
    svg.classList.add('dragging');
    updateDrag();
    drag.raf = requestAnimationFrame(autoPan);
  }

  function endDrag({ drop }: { drop: boolean }): void {
    if (!drag) {
      return;
    }
    clearTimeout(drag.timer);
    cancelAnimationFrame(drag.raf!);
    const { active, id, target } = drag;
    drag = null;
    if (!active) {
      return;
    }
    justDragged = true;
    dragId = null;
    ghost.hidden = true;
    tip.hidden = true;
    indicatorLayer.replaceChildren();
    svg.classList.remove('dragging');
    refresh();
    if (!drop || !target) {
      return;
    }
    if (target.ok) {
      if (!target.noop) {
        onDrop?.(id, target);
      }
    }
    else {
      onRefused?.(target.reason ?? '');
    }
  }

  svg.addEventListener('pointerdown', (e) => {
    svg.focus({ preventScroll: true });
    downId = e.pointerId;
    moved = false;
    if (justDragged) {
      justDragged = false; notify();
    }
    if (drag) {
      endDrag({ drop: false });
    } // a second finger cancels a drag
    const onNode = (e.target as Element).closest<SVGElement>('[data-id]');
    if (e.pointerType === 'mouse') {
      if (e.button !== 0) {
        return;
      }
      mouseHeld = true;
      if (onNode && !spaceDown) { // a press on a node may become a drag; a plain click selects it
        drag = { id: onNode.dataset['id']!, pointerId: key(e), x0: e.clientX, y0: e.clientY, touch: false,
          active: false, pos: local(e) };
        return; // no pointer capture yet: a plain click must still reach the node
      }
      startPan(e);
    }
    else if (onNode && !pointers.size) { // touch: rest on a node to drag it, move at once to pan
      drag = { id: onNode.dataset['id']!, pointerId: key(e), x0: e.clientX, y0: e.clientY, touch: true, active: false,
        pos: local(e) };
      drag.timer = setTimeout(activateDrag, LONG_PRESS);
    }
    else {
      startPan(e);
    }
  });

  svg.addEventListener('pointermove', (e) => {
    if (drag && drag.pointerId === key(e)) {
      drag.pos = local(e);
      if (drag.active) {
        updateDrag(); return;
      }
      const dist = Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0);
      if (!drag.touch && dist > DRAG_THRESHOLD) {
        // the project root cannot move: grabbing it pans the view
        if (drag.id === tree!.rootId) {
          drag = null; startPan(e);
        }
        else {
          activateDrag();
        }
      }
      else if (drag.touch && dist > 8) { // finger moved before the long press: it is a pan
        clearTimeout(drag.timer);
        drag = null;
        startPan(e);
      }
      return;
    }
    if (!pointers.has(key(e))) {
      return;
    }
    pointers.set(key(e), local(e));
    const g = gesture();
    let next = panBy(vp, g.mx - last!.mx, g.my - last!.my);
    if (pointers.size > 1 && last!.d > 0) {
      next = zoomAt(next, g.d / last!.d, g.mx, g.my);
    }
    if (Math.abs(g.mx - last!.mx) + Math.abs(g.my - last!.my) > 0) {
      moved = true; touched = true;
    }
    last = g;
    applyViewport(next);
  });

  const endPointer = (e: PointerEvent, cancelled: boolean): void => {
    if (e.pointerType === 'mouse') {
      mouseHeld = false;
    }
    if (drag && drag.pointerId === key(e)) {
      endDrag({ drop: !cancelled }); return;
    }
    if (!pointers.delete(key(e))) {
      return;
    }
    last = pointers.size ? gesture() : null;
    if (!pointers.size) {
      svg.classList.remove('panning');
    }
  };
  svg.addEventListener('pointerup', (e) => endPointer(e, false));
  svg.addEventListener('pointercancel', (e) => endPointer(e, true));

  svg.addEventListener('click', (e) => {
    if (moved) {
      moved = false; return;
    }
    const chev = (e.target as Element).closest<SVGElement>('[data-chevron]');
    if (chev) {
      onToggleCollapse?.(chev.dataset['chevron']!); return;
    }
    const n = (e.target as Element).closest<SVGElement>('[data-id]');
    api.select(n ? n.dataset['id']! : null, { scrollIntoView: !!n });
  });

  svg.addEventListener('dblclick', (e) => {
    const n = (e.target as Element).closest<SVGElement>('[data-id]');
    if (n) {
      onActivate?.(n.dataset['id']!);
    }
  });

  svg.addEventListener('keydown', (e) => {
    if (e.key === ' ') {
      spaceDown = true; svg.classList.add('space'); e.preventDefault(); return;
    }
    if (e.key === 'Escape' && drag?.active) {
      endDrag({ drop: false }); return;
    }
    if (selected) {
      return;
    } // with a selection the arrows belong to node navigation
    const step = 60;
    const d = ({ ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step],
      ArrowDown: [0, -step] } as Record<string, [number, number] | undefined>)[e.key];
    if (d) {
      e.preventDefault(); applyViewport(panBy(vp, ...d));
    }
  });
  svg.addEventListener('keyup', (e) => {
    if (e.key === ' ') {
      spaceDown = false; svg.classList.remove('space');
    }
  });
  svg.addEventListener('blur', () => {
    spaceDown = false; svg.classList.remove('space');
  });

  new ResizeObserver(() => onViewport?.(vp)).observe(svg);
  applyViewport(vp);
  return api;
}
