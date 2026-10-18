// SVG chart: one transform on a root group for zoom/pan, nodes re-rendered by keyed diffing.
import { codes } from '../model/numbering.js';
import { rollup } from '../model/rollup.js';
import { node } from '../model/tree.js';
import { ACTIVITY_BAR, ACTIVITY_INSET, ELEMENT_PAD, HEADER_HEIGHT, layout } from '../layout/layout.js';
import { wrapText } from '../layout/text.js';
import { fmtEffort, fmtTotal } from './format.js';
import { fit, panBy, reveal, zoomAt } from './viewport.js';

const NS = 'http://www.w3.org/2000/svg';
const LINE_HEIGHT = 17;
const MAX_LINES = 3;
const SMALL_CHAR = 6.4; // approx. glyph width of 11.5 px tabular figures, to place the "incomplete" mark

function el(name, attrs = {}, text) {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

// canvas-based width of a string in the node label font
export function createMeasurer(font = '13px "IBM Plex Sans Condensed", sans-serif') {
  const ctx = document.createElement('canvas').getContext('2d');
  return (str) => {
    ctx.font = font; // set each time so a font that finishes loading later is picked up
    return ctx.measureText(str).width;
  };
}

export function createChart(container, { measureText, onSelect, onToggleCollapse, onViewport, onActivate } = {}) {
  const svg = el('svg', { class: 'chart', tabindex: '0', role: 'img', 'aria-label': 'WBS chart' });
  const world = el('g');
  const edgeLayer = el('g');
  const nodeLayer = el('g');
  world.append(edgeLayer, nodeLayer);
  svg.append(world);
  container.append(svg);

  let tree = null;
  let options = { showActivities: true };
  let result = null;
  let selected = null;
  let vp = { scale: 1, tx: 0, ty: 0 };
  const listeners = new Set();
  const notify = () => listeners.forEach((fn) => fn());
  const nodeViews = new Map(); // id -> { g, sig }
  const edgeViews = new Map(); // "from>to" -> { path, sig }

  const size = () => {
    const r = svg.getBoundingClientRect();
    return { w: r.width, h: r.height };
  };

  function applyViewport(next) {
    vp = next;
    world.setAttribute('transform', `translate(${vp.tx} ${vp.ty}) scale(${vp.scale})`);
    onViewport?.(vp);
    notify();
  }

  // ---- rendering ----

  function drawNode(g, p, n, info) {
    g.replaceChildren();
    const isAct = p.kind === 'activity';
    const pad = isAct ? ACTIVITY_BAR + ELEMENT_PAD : ELEMENT_PAD;
    const textW = p.w - (isAct ? ACTIVITY_INSET : 2 * ELEMENT_PAD);
    const lines = wrapText(n.name, textW, measureText ?? ((s) => s.length * 6), MAX_LINES);

    g.append(el('rect', { class: 'n-rect', width: p.w, height: p.h, rx: isAct ? 4 : 6 }));
    if (isAct) g.append(el('rect', { class: 'n-bar', width: ACTIVITY_BAR, height: p.h, rx: 1 }));
    g.append(el('text', { class: 'code', x: pad, y: 8 + 11 }, info.code));

    const total = isAct ? fmtEffort(n.effort) : fmtTotal(info.hours, info.unit, info.hoursPerDay);
    const totalText = (info.rough ? 'rough ' : '') + total;
    g.append(el('text', { class: 'total' + (info.rough ? ' rough' : ''), x: p.w - ELEMENT_PAD, y: 8 + 11, 'text-anchor': 'end' }, totalText));
    if (info.incomplete && !isAct) {
      const cx = p.w - ELEMENT_PAD - totalText.length * SMALL_CHAR - 10;
      const mark = el('g', { class: 'incomplete', transform: `translate(${cx} ${8 + 6})` });
      mark.append(el('title', {}, 'Some activities below have no estimate (counted as 0)'), el('circle', { r: 6 }), el('text', { y: 3.5, 'text-anchor': 'middle' }, '!'));
      g.append(mark);
    }
    lines.forEach((line, i) => {
      g.append(el('text', { class: 'name', x: pad, y: 8 + HEADER_HEIGHT + 2 + i * LINE_HEIGHT + 13 }, line));
    });

    if (info.chevron) {
      const label = n.collapsed ? `+${p.hidden}` : '−';
      const w = n.collapsed ? Math.max(18, label.length * 7 + 10) : 16;
      const chev = el('g', { class: 'chev', 'data-chevron': p.id, transform: `translate(${p.w / 2} ${p.h})`, role: 'button', 'aria-label': n.collapsed ? 'Expand' : 'Collapse' });
      chev.append(el('rect', { x: -w / 2, y: -8, width: w, height: 16, rx: 8 }), el('text', { y: 4, 'text-anchor': 'middle' }, label));
      g.append(chev);
    }
  }

  function refresh() {
    if (!tree) return;
    result = layout(tree, { showActivities: options.showActivities, measureText });
    const totals = rollup(tree);
    const code = codes(tree);
    const { displayUnit: unit, hoursPerDay } = tree.settings;

    const live = new Set();
    for (const p of result.nodes.values()) {
      live.add(p.id);
      const n = node(tree, p.id);
      const t = totals.get(p.id);
      const hasElems = n.type === 'element' && n.children.some((c) => node(tree, c).type === 'element');
      const hasActs = n.type === 'element' && n.children.length > 0 && !hasElems;
      const info = {
        code: code.get(p.id), hours: t.hours, rough: t.rough && p.kind === 'planningPackage', incomplete: t.incomplete, unit, hoursPerDay,
        chevron: hasElems || (hasActs && options.showActivities),
      };
      const sig = JSON.stringify([p.x, p.y, p.w, p.h, p.kind, p.hidden, n.name, n.collapsed, info, n.type === 'activity' ? n.effort : 0, p.id === selected]);
      let view = nodeViews.get(p.id);
      if (!view) {
        const g = el('g', { 'data-id': p.id });
        nodeLayer.append(g);
        view = { g, sig: '' };
        nodeViews.set(p.id, view);
      }
      if (view.sig !== sig) {
        view.sig = sig;
        view.g.setAttribute('transform', `translate(${p.x} ${p.y})`);
        view.g.setAttribute('class', `node k-${p.kind}${p.id === selected ? ' sel' : ''}`);
        drawNode(view.g, p, n, info);
      }
    }
    for (const [id, view] of nodeViews) {
      if (!live.has(id)) { view.g.remove(); nodeViews.delete(id); }
    }

    const liveEdges = new Set();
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

  // ---- public api ----

  const api = {
    svg,
    setTree(t, o = options) {
      tree = t;
      options = o;
      if (selected && !t.nodes[selected]) selected = null;
      refresh();
    },
    refresh,
    get viewport() { return vp; },
    get bounds() { return result ?? { width: 0, height: 0 }; },
    fit() { if (result) applyViewport(fit(result, size())); },
    zoomBy(factor) { const s = size(); applyViewport(zoomAt(vp, factor, s.w / 2, s.h / 2)); },
    zoomTo(scale) { this.zoomBy(scale / vp.scale); },
    select(id, { scrollIntoView = true } = {}) {
      selected = id;
      refresh();
      if (id && scrollIntoView && result?.nodes.has(id)) {
        const p = result.nodes.get(id);
        applyViewport(reveal(vp, p, size()));
      }
      onSelect?.(id);
    },
    get selected() { return selected; },
    // called after every refresh and viewport change (overlays reposition themselves)
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    // node rectangle in container pixels, or null if the node is not currently drawn
    screenRect(id) {
      const p = result?.nodes.get(id);
      return p ? { x: p.x * vp.scale + vp.tx, y: p.y * vp.scale + vp.ty, w: p.w * vp.scale, h: p.h * vp.scale } : null;
    },
    get size() { return size(); },
    focus() { svg.focus({ preventScroll: true }); },
  };

  // ---- interaction: wheel, drag, pinch, keyboard ----

  const local = (e) => {
    const r = svg.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) { // ctrl/cmd + wheel, and trackpad pinch (reported as ctrl+wheel)
      const [x, y] = local(e);
      // a mouse notch reports +-100, a pinch many small deltas: clamp so a notch is about 1.3x
      applyViewport(zoomAt(vp, Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) * 0.006), x, y));
    } else { // two-finger scroll pans
      applyViewport(panBy(vp, e.shiftKey ? -e.deltaY : -e.deltaX, e.shiftKey ? 0 : -e.deltaY));
    }
  }, { passive: false });

  const pointers = new Map();
  let last = null;
  let moved = false;
  let spaceDown = false;

  const gesture = () => {
    const pts = [...pointers.values()];
    const mx = pts.reduce((s, q) => s + q[0], 0) / pts.length;
    const my = pts.reduce((s, q) => s + q[1], 0) / pts.length;
    const d = pts.length > 1 ? Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]) : 0;
    return { mx, my, d };
  };

  svg.addEventListener('pointerdown', (e) => {
    svg.focus({ preventScroll: true });
    const onNode = !!e.target.closest('[data-id]');
    if (e.pointerType === 'mouse' && (e.button !== 0 || (onNode && !spaceDown))) return;
    pointers.set(e.pointerId, local(e));
    svg.setPointerCapture(e.pointerId);
    last = gesture();
    moved = false;
    svg.classList.add('panning');
  });

  svg.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, local(e));
    const g = gesture();
    let next = panBy(vp, g.mx - last.mx, g.my - last.my);
    if (pointers.size > 1 && last.d > 0) next = zoomAt(next, g.d / last.d, g.mx, g.my);
    if (Math.abs(g.mx - last.mx) + Math.abs(g.my - last.my) > 0) moved = true;
    last = g;
    applyViewport(next);
  });

  const endPointer = (e) => {
    if (!pointers.delete(e.pointerId)) return;
    last = pointers.size ? gesture() : null;
    if (!pointers.size) svg.classList.remove('panning');
  };
  svg.addEventListener('pointerup', endPointer);
  svg.addEventListener('pointercancel', endPointer);

  svg.addEventListener('click', (e) => {
    if (moved) { moved = false; return; }
    const chev = e.target.closest('[data-chevron]');
    if (chev) { onToggleCollapse?.(chev.dataset.chevron); return; }
    const n = e.target.closest('[data-id]');
    api.select(n ? n.dataset.id : null, { scrollIntoView: !!n });
  });

  svg.addEventListener('dblclick', (e) => {
    const n = e.target.closest('[data-id]');
    if (n) onActivate?.(n.dataset.id);
  });

  svg.addEventListener('keydown', (e) => {
    if (e.key === ' ') { spaceDown = true; svg.classList.add('space'); e.preventDefault(); return; }
    if (selected) return; // with a selection the arrows belong to node navigation (editing phase)
    const step = 60;
    const d = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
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
