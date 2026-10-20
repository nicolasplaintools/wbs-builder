// SVG chart: one transform on a root group for zoom/pan, nodes re-rendered by keyed diffing.
import { codes } from '../model/numbering.js';
import { rollup } from '../model/rollup.js';
import { element, node, parentOf, type Kind, type Tree, type Unit, type WbsNode } from '../model/tree.js';
import { ACTIVITY_BAR, ACTIVITY_INSET, ELEMENT_PAD, HEADER_HEIGHT, layout, type LayoutResult, type Placed } from '../layout/layout.js';
import { wrapText } from '../layout/text.js';
import { dropTarget, type DropTarget } from './drop.js';
import { fmtEffort, fmtElementTotal, fmtTotal } from './format.js';
import { fit, panBy, reveal, zoomAt, type Size, type Viewport } from './viewport.js';

const NS = 'http://www.w3.org/2000/svg';
const LINE_HEIGHT = 17;
const MAX_LINES = 3;
const SMALL_CHAR = 6.4; // approx. glyph width of 11.5 px tabular figures, to place the "incomplete" mark
const DRAG_THRESHOLD = 5; // px a mouse must travel before a press becomes a drag
const LONG_PRESS = 400; // ms a finger must rest on a node to drag it instead of panning
const KIND_LABEL: Record<Kind, string> = { project: 'project', summary: 'summary package', workPackage: 'work package', planningPackage: 'planning package', activity: 'activity' };

function el<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number> = {}, text?: string): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text !== undefined) e.textContent = text;
  return e;
}

function div(cls: string): HTMLDivElement {
  const d = document.createElement('div');
  d.className = cls;
  d.hidden = true;
  return d;
}

// canvas-based width of a string in the node label font
export function createMeasurer(font = '13px "IBM Plex Sans Condensed", sans-serif'): (s: string) => number {
  const ctx = document.createElement('canvas').getContext('2d')!;
  return (str: string) => {
    ctx.font = font; // set each time so a font that finishes loading later is picked up
    return ctx.measureText(str).width;
  };
}

export interface NodeInfo { code: string; hours: number; incomplete: boolean; rough: boolean; unit: Unit; hoursPerDay: number; chevron: boolean }
export interface ChartOptions {
  measureText?: (s: string) => number;
  onSelect?: (id: string | null) => void;
  onToggleCollapse?: (id: string) => void;
  onViewport?: (vp: Viewport) => void;
  onActivate?: (id: string) => void;
  onDrop?: (id: string, target: DropTarget) => void;
  onRefused?: (reason: string) => void;
}
export interface Preview { tiles: { x: number; y: number; w: number; h: number; label: string }[]; dx: number; dy: number }
interface DragState {
  id: string; pointerId: string | number; x0: number; y0: number; touch: boolean; active: boolean;
  pos: [number, number]; timer?: ReturnType<typeof setTimeout>; target?: DropTarget | null; raf?: number;
}
export type Chart = ReturnType<typeof createChart>;

export function createChart(container: HTMLElement, { measureText, onSelect, onToggleCollapse, onViewport, onActivate, onDrop, onRefused }: ChartOptions = {}) {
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
  const edgeViews = new Map<string, { path: SVGPathElement; sig: string }>();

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

  function drawNode(g: SVGGElement, p: Placed, n: WbsNode, info: NodeInfo): void {
    g.replaceChildren();
    const isAct = p.kind === 'activity';
    const pad = isAct ? ACTIVITY_BAR + ELEMENT_PAD : ELEMENT_PAD;
    const textW = p.w - (isAct ? ACTIVITY_INSET : 2 * ELEMENT_PAD);
    const lines = wrapText(n.name, textW, measureText ?? ((s) => s.length * 6), MAX_LINES);

    g.append(el('rect', { class: 'n-rect', width: p.w, height: p.h, rx: isAct ? 4 : 6 }));
    if (isAct) g.append(el('rect', { class: 'n-bar', width: ACTIVITY_BAR, height: p.h, rx: 1 }));
    g.append(el('text', { class: 'code', x: pad, y: 8 + 11 }, info.code));

    // a planning package has no activities yet: it shows only its rough estimate, if it has one
    const totalText = isAct ? fmtEffort(n.type === 'activity' ? n.effort : null) : fmtElementTotal(p.kind, info, info.unit, info.hoursPerDay);
    g.append(el('text', { class: 'total', x: p.w - ELEMENT_PAD, y: 8 + 11, 'text-anchor': 'end' }, totalText));
    if (info.incomplete && !isAct) {
      const cx = p.w - ELEMENT_PAD - totalText.length * SMALL_CHAR - 10;
      const mark = el('g', { class: 'incomplete', transform: `translate(${cx} ${8 + 6})` });
      mark.append(el('title', {}, 'Effort is missing below: activities without an estimate (counted as 0) or packages without activities'), el('circle', { r: 6 }), el('text', { y: 3.5, 'text-anchor': 'middle' }, '!'));
      g.append(mark);
    }
    lines.forEach((line, i) => {
      g.append(el('text', { class: 'name', x: pad, y: 8 + HEADER_HEIGHT + 2 + i * LINE_HEIGHT + 13 }, line));
    });

    if (info.chevron) {
      const collapsed = n.type === 'element' && n.collapsed;
      const label = collapsed ? `+${p.hidden}` : '−';
      const w = collapsed ? Math.max(18, label.length * 7 + 10) : 16;
      const chev = el('g', { class: 'chev', 'data-chevron': p.id, transform: `translate(${p.w / 2} ${p.h})`, role: 'button', 'aria-label': collapsed ? 'Expand' : 'Collapse' });
      chev.append(el('rect', { x: -w / 2, y: -8, width: w, height: 16, rx: 8 }), el('text', { y: 4, 'text-anchor': 'middle' }, label));
      g.append(chev);
    }
  }

  // ARIA tree position of a node: flat treeitems with level / position / set size
  function ariaFor(p: Placed, n: WbsNode, info: NodeInfo): Record<string, string | number> {
    const parent = parentOf(tree!, p.id);
    const siblings = parent ? element(tree!, parent).children : [p.id];
    const level = p.kind === 'activity' ? result!.nodes.get(parent!)!.level! + 1 : p.level!;
    const total = p.kind === 'activity' ? fmtEffort(n.type === 'activity' ? n.effort : null) : fmtElementTotal(p.kind, info, info.unit, info.hoursPerDay) || fmtTotal(info.hours, info.unit, info.hoursPerDay);
    const roughNote = info.rough ? (p.kind === 'planningPackage' ? ' (rough estimate)' : ' (includes rough estimates)') : '';
    const label = `${info.code} ${n.name}, ${KIND_LABEL[p.kind]}${total ? `, ${total.replace(/^(~|rough )/, '')}${roughNote}` : ''}`;
    return { 'aria-level': level, 'aria-posinset': siblings.indexOf(p.id) + 1, 'aria-setsize': siblings.length, 'aria-label': label, ...(info.chevron ? { 'aria-expanded': String(!(n.type === 'element' && n.collapsed)) } : {}) };
  }

  function refresh(): void {
    if (!tree) return;
    result = layout(tree, { rootId: viewRoot && tree.nodes[viewRoot] ? viewRoot : tree.rootId, showActivities: options.showActivities, measureText });
    const totals = rollup(tree);
    const code = codes(tree);
    const { displayUnit: unit, hoursPerDay } = tree.settings;

    const live = new Set();
    for (const p of result.nodes.values()) {
      live.add(p.id);
      const n = node(tree, p.id);
      const t = totals.get(p.id)!;
      const hasElems = n.type === 'element' && n.children.some((c) => node(tree!, c).type === 'element');
      const hasActs = n.type === 'element' && n.children.length > 0 && !hasElems;
      const info: NodeInfo = {
        code: code.get(p.id)!, hours: t.hours, incomplete: t.incomplete, rough: t.rough, unit, hoursPerDay,
        chevron: hasElems || (hasActs && options.showActivities),
      };
      const aria = ariaFor(p, n, info);
      const dim = p.id === cutId || p.id === dragId;
      const sig = JSON.stringify([p.x, p.y, p.w, p.h, p.kind, p.hidden, n.name, n.type === 'element' && n.collapsed, info, n.type === 'activity' ? n.effort : 0, p.id === selected, dim, aria]);
      let view = nodeViews.get(p.id);
      if (!view) {
        const g = el('g', { 'data-id': p.id, id: `node-${p.id}`, role: 'treeitem' });
        nodeLayer.append(g);
        view = { g, sig: '' };
        nodeViews.set(p.id, view);
      }
      if (view.sig !== sig) {
        view.sig = sig;
        view.g.setAttribute('transform', `translate(${p.x} ${p.y})`);
        view.g.setAttribute('class', `node k-${p.kind}${p.id === selected ? ' sel' : ''}${dim ? ' dim' : ''}`);
        view.g.setAttribute('aria-selected', String(p.id === selected));
        for (const a of ['aria-expanded']) view.g.removeAttribute(a);
        for (const [k, v] of Object.entries(aria)) view.g.setAttribute(k, String(v));
        drawNode(view.g, p, n, info);
      }
    }
    for (const [id, view] of nodeViews) {
      if (!live.has(id)) { view.g.remove(); nodeViews.delete(id); }
    }

    const liveEdges = new Set<string>();
    for (const e of result.edges) {
      const key = `${e.from}>${e.to}`;
      liveEdges.add(key);
      const d = 'M' + e.points.map((q) => q.join(' ')).join(' L');
      let view = edgeViews.get(key);
      if (!view) {
        view = { path: el('path', { class: 'edge' }), sig: '' };
        edgeLayer.append(view.path);
        edgeViews.set(key, view);
      }
      if (view.sig !== d) { view.sig = d; view.path.setAttribute('d', d); }
    }
    for (const [key, view] of edgeViews) {
      if (!liveEdges.has(key)) { view.path.remove(); edgeViews.delete(key); }
    }
    notify();
  }

  function setSelected(id: string | null): void {
    selected = id;
    if (id) svg.setAttribute('aria-activedescendant', `node-${id}`);
    else svg.removeAttribute('aria-activedescendant');
  }

  // ---- public api ----

  const api = {
    svg,
    setTree(t: Tree, o = options) {
      tree = t;
      options = o;
      if (selected && !t.nodes[selected]) setSelected(null);
      if (cutId && !t.nodes[cutId]) cutId = null;
      refresh();
    },
    refresh,
    // show one branch alone (null: everything); true when the view changed
    setViewRoot(id: string | null): boolean {
      if (id === viewRoot) return false;
      viewRoot = id;
      refresh();
      return true;
    },
    get viewport() { return vp; },
    setViewport(next: Viewport) { touched = true; applyViewport(next); },
    get bounds() { return result ?? { width: 0, height: 0 }; },
    get layout(): LayoutResult | null { return result; },
    fit() { if (result) { touched = false; applyViewport(fit(result, size())); } },
    get touched() { return touched; },
    zoomBy(factor: number) { touched = true; const s = size(); applyViewport(zoomAt(vp, factor, s.w / 2, s.h / 2)); },
    zoomTo(scale: number) { this.zoomBy(scale / vp.scale); },
    select(id: string | null, { scrollIntoView = true }: { scrollIntoView?: boolean } = {}) {
      setSelected(id);
      refresh();
      if (id && scrollIntoView && result?.nodes.has(id)) applyViewport(reveal(vp, result.nodes.get(id)!, size()));
      onSelect?.(id);
    },
    get selected() { return selected; },
    // sheet grid of the print panel: { tiles: [{ x, y, w, h, label }], dx, dy } in chart pixels, or null
    setPreview(preview: Preview | null) {
      previewLayer.replaceChildren();
      if (!preview) return;
      const g = el('g', { transform: `translate(${preview.dx} ${preview.dy})` });
      for (const t of preview.tiles) {
        g.append(el('rect', { class: 'preview-tile', x: t.x, y: t.y, width: t.w, height: t.h }));
        g.append(el('text', { class: 'preview-label', x: t.x + 14, y: t.y + 34 }, t.label));
      }
      previewLayer.append(g);
    },
    // the node waiting to be pasted after Cut, shown dimmed
    setCut(id: string | null) { cutId = id; refresh(); },
    get cutId() { return cutId; },
    get dragging() { return !!drag?.active; },
    get justDragged() { return justDragged; },
    // called after every refresh and viewport change (overlays reposition themselves)
    subscribe(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn); },
    // node rectangle in container pixels, or null if the node is not currently drawn
    screenRect(id: string): { x: number; y: number; w: number; h: number } | null {
      const p = result?.nodes.get(id);
      return p ? { x: p.x * vp.scale + vp.tx, y: p.y * vp.scale + vp.ty, w: p.w * vp.scale, h: p.h * vp.scale } : null;
    },
    get size(): Size { return size(); },
    focus() { svg.focus({ preventScroll: true }); },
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
    } else { // two-finger scroll pans
      applyViewport(panBy(vp, e.shiftKey ? -e.deltaY : -e.deltaX, e.shiftKey ? 0 : -e.deltaY));
    }
  }, { passive: false });

  const pointers = new Map<string | number, [number, number]>(); // pointers that are panning / pinching
  let last: { mx: number; my: number; d: number } | null = null;
  let moved = false;
  let spaceDown = false;
  // Some setups report a mouse's moves under a different pointerId than its press and release, so all
  // mouse events share one key. The id of the press is kept for pointer capture.
  // While the left button is held after a mouse press, moves with that button down belong to the press, whatever they claim to be.
  let mouseHeld = false;
  const key = (e: PointerEvent): string | number => (e.pointerType === 'mouse' || (mouseHeld && e.buttons & 1) ? 'mouse' : e.pointerId);
  let downId = 0;
  const capture = (id: number): void => { try { svg.setPointerCapture(id); } catch { /* the pointer is gone: nothing to capture */ } };
  let justDragged = false; // a drag has just ended: the node's menu stays away until the next press
  let drag: DragState | null = null;

  const gesture = () => {
    const pts = [...pointers.values()];
    const mx = pts.reduce((s, q) => s + q[0], 0) / pts.length;
    const my = pts.reduce((s, q) => s + q[1], 0) / pts.length;
    const d = pts.length > 1 ? Math.hypot(pts[0]![0] - pts[1]![0], pts[0]![1] - pts[1]![1]) : 0;
    return { mx, my, d };
  };

  function startPan(e: PointerEvent): void {
    pointers.set(key(e), local(e));
    capture(e.pointerType === 'mouse' ? downId : e.pointerId);
    last = gesture();
    svg.classList.add('panning');
  }

  // -- node dragging --

  function drawIndicator(target: DropTarget | null | undefined): void {
    indicatorLayer.replaceChildren();
    if (!target) return;
    const i = target.indicator;
    const cls = `drop-ind ${target.ok ? 'ok' : 'bad'}`;
    if (i.type === 'box') indicatorLayer.append(el('rect', { class: cls, x: i.x - 3, y: i.y - 3, width: i.w + 6, height: i.h + 6, rx: 8 }));
    else if (i.type === 'vbar') indicatorLayer.append(el('rect', { class: cls + ' bar', x: i.x - 2, y: i.y, width: 4, height: i.h, rx: 2 }));
    else indicatorLayer.append(el('rect', { class: cls + ' bar', x: i.x, y: i.y - 2, width: i.w, height: 4, rx: 2 }));
  }

  function updateDrag(): void {
    if (!drag) return;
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
    if (!drag?.active) return;
    const { w, h } = size();
    const [x, y] = drag.pos;
    const edge = 48;
    const dx = x < edge ? 12 : x > w - edge ? -12 : 0;
    const dy = y < edge ? 12 : y > h - edge ? -12 : 0;
    if (dx || dy) { applyViewport(panBy(vp, dx, dy)); updateDrag(); }
    drag.raf = requestAnimationFrame(autoPan);
  }

  function activateDrag(): void {
    if (!drag || drag.active) return;
    if (drag.id === tree!.rootId) { drag = null; return; } // the project root cannot move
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
    if (!drag) return;
    clearTimeout(drag.timer);
    cancelAnimationFrame(drag.raf!);
    const { active, id, target } = drag;
    drag = null;
    if (!active) return;
    justDragged = true;
    dragId = null;
    ghost.hidden = true;
    tip.hidden = true;
    indicatorLayer.replaceChildren();
    svg.classList.remove('dragging');
    refresh();
    if (!drop || !target) return;
    if (target.ok) { if (!target.noop) onDrop?.(id, target); }
    else onRefused?.(target.reason ?? '');
  }

  svg.addEventListener('pointerdown', (e) => {
    svg.focus({ preventScroll: true });
    downId = e.pointerId;
    moved = false;
    if (justDragged) { justDragged = false; notify(); }
    if (drag) endDrag({ drop: false }); // a second finger cancels a drag
    const onNode = (e.target as Element).closest<SVGElement>('[data-id]');
    if (e.pointerType === 'mouse') {
      if (e.button !== 0) return;
      mouseHeld = true;
      if (onNode && !spaceDown) { // a press on a node may become a drag; a plain click selects it
        drag = { id: onNode.dataset['id']!, pointerId: key(e), x0: e.clientX, y0: e.clientY, touch: false, active: false, pos: local(e) };
        return; // no pointer capture yet: a plain click must still reach the node
      }
      startPan(e);
    } else if (onNode && !pointers.size) { // touch: rest on a node to drag it, move at once to pan
      drag = { id: onNode.dataset['id']!, pointerId: key(e), x0: e.clientX, y0: e.clientY, touch: true, active: false, pos: local(e) };
      drag.timer = setTimeout(activateDrag, LONG_PRESS);
    } else {
      startPan(e);
    }
  });

  svg.addEventListener('pointermove', (e) => {
    if (drag && drag.pointerId === key(e)) {
      drag.pos = local(e);
      if (drag.active) { updateDrag(); return; }
      const dist = Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0);
      if (!drag.touch && dist > DRAG_THRESHOLD) {
        if (drag.id === tree!.rootId) { drag = null; startPan(e); } // the project root cannot move: grabbing it pans the view
        else activateDrag();
      }
      else if (drag.touch && dist > 8) { // finger moved before the long press: it is a pan
        clearTimeout(drag.timer);
        drag = null;
        startPan(e);
      }
      return;
    }
    if (!pointers.has(key(e))) return;
    pointers.set(key(e), local(e));
    const g = gesture();
    let next = panBy(vp, g.mx - last!.mx, g.my - last!.my);
    if (pointers.size > 1 && last!.d > 0) next = zoomAt(next, g.d / last!.d, g.mx, g.my);
    if (Math.abs(g.mx - last!.mx) + Math.abs(g.my - last!.my) > 0) { moved = true; touched = true; }
    last = g;
    applyViewport(next);
  });

  const endPointer = (e: PointerEvent, cancelled: boolean): void => {
    if (e.pointerType === 'mouse') mouseHeld = false;
    if (drag && drag.pointerId === key(e)) { endDrag({ drop: !cancelled }); return; }
    if (!pointers.delete(key(e))) return;
    last = pointers.size ? gesture() : null;
    if (!pointers.size) svg.classList.remove('panning');
  };
  svg.addEventListener('pointerup', (e) => endPointer(e, false));
  svg.addEventListener('pointercancel', (e) => endPointer(e, true));

  svg.addEventListener('click', (e) => {
    if (moved) { moved = false; return; }
    const chev = (e.target as Element).closest<SVGElement>('[data-chevron]');
    if (chev) { onToggleCollapse?.(chev.dataset['chevron']!); return; }
    const n = (e.target as Element).closest<SVGElement>('[data-id]');
    api.select(n ? n.dataset['id']! : null, { scrollIntoView: !!n });
  });

  svg.addEventListener('dblclick', (e) => {
    const n = (e.target as Element).closest<SVGElement>('[data-id]');
    if (n) onActivate?.(n.dataset['id']!);
  });

  svg.addEventListener('keydown', (e) => {
    if (e.key === ' ') { spaceDown = true; svg.classList.add('space'); e.preventDefault(); return; }
    if (e.key === 'Escape' && drag?.active) { endDrag({ drop: false }); return; }
    if (selected) return; // with a selection the arrows belong to node navigation
    const step = 60;
    const d = ({ ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] } as Record<string, [number, number]>)[e.key];
    if (d) { e.preventDefault(); applyViewport(panBy(vp, ...d)); }
  });
  svg.addEventListener('keyup', (e) => {
    if (e.key === ' ') { spaceDown = false; svg.classList.remove('space'); }
  });
  svg.addEventListener('blur', () => { spaceDown = false; svg.classList.remove('space'); });

  new ResizeObserver(() => onViewport?.(vp)).observe(svg);
  applyViewport(vp);
  return api;
}
