// Pointer, wheel and key input of the chart: pan, pinch, wheel zoom, node dragging with its drop indicator.
// It knows nothing about drawing; the chart gives it a host to read and change the view.
import { node, type Tree } from '../../model/tree.js';
import type { LayoutResult } from '../../layout/layout.js';
import { indicatorShape } from './drop-indicator.js';
import type { DragState } from './drag-state.js';
import { dropTarget, type DropTarget } from './drop.js';
import { gestureOf, panBy, zoomAt, type Viewport } from '../viewport.js';

const DRAG_THRESHOLD = 5; // px a mouse must travel before a press becomes a drag
const LONG_PRESS = 400; // ms a finger must rest on a node to drag it instead of panning

export interface InputHost {
  svg: SVGElement;
  ghost: HTMLElement;
  tip: HTMLElement;
  indicatorLayer: SVGElement;
  tree: () => Tree | null;
  result: () => LayoutResult | null;
  viewport: () => Viewport;
  applyViewport: (vp: Viewport) => void;
  markTouched: () => void;
  size: () => { w: number; h: number };
  selected: () => string | null;
  select: (id: string | null, o?: { scrollIntoView?: boolean }) => void;
  setDragId: (id: string | null) => void;
  refresh: () => void;
  notify: () => void;
  onToggleCollapse: ((id: string) => void) | undefined;
  onActivate: ((id: string) => void) | undefined;
  onDrop: ((id: string, target: DropTarget) => void) | undefined;
  onRefused: ((reason: string) => void) | undefined;
}

type Gesture = ReturnType<typeof gestureOf>;
const idOf = (target: EventTarget | null): string | undefined =>
  (target as Element).closest<SVGElement>('[data-id]')?.dataset['id'];

export class ChartInput {
  justDragged = false; // a drag has just ended: the node's menu stays away until the next press
  private readonly pointers = new Map<string | number, [number, number]>(); // pointers that are panning / pinching
  private last: Gesture | null = null;
  private moved = false;
  private spaceDown = false;
  // Some setups report a mouse's moves under a different pointerId than its press and release, so all
  // mouse events share one key. The id of the press is kept for pointer capture.
  // While the left button is held after a mouse press, moves with that button down belong to the press, whatever they
  // claim to be.
  private mouseHeld = false;
  private downId = 0;
  private drag: DragState | null = null;

  constructor(private readonly host: InputHost) {
    const { svg } = host;
    svg.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    svg.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    svg.addEventListener('pointermove', (e) => this.onPointerMove(e));
    svg.addEventListener('pointerup', (e) => this.endPointer(e, false));
    svg.addEventListener('pointercancel', (e) => this.endPointer(e, true));
    svg.addEventListener('click', (e) => this.onClick(e));
    svg.addEventListener('dblclick', (e) => {
      const id = idOf(e.target);
      if (id) {
        host.onActivate?.(id);
      }
    });
    svg.addEventListener('keydown', (e) => this.onKeyDown(e));
    svg.addEventListener('keyup', (e) => {
      if (e.key === ' ') {
        this.setSpace(false);
      }
    });
    svg.addEventListener('blur', () => this.setSpace(false));
  }

  get dragging(): boolean {
    return !!this.drag?.active;
  }

  private local(e: { clientX: number; clientY: number }): [number, number] {
    const r = this.host.svg.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  private toWorld([x, y]: [number, number]): [number, number] {
    const vp = this.host.viewport();
    return [(x - vp.tx) / vp.scale, (y - vp.ty) / vp.scale];
  }

  private key(e: PointerEvent): string | number {
    return e.pointerType === 'mouse' || (this.mouseHeld && e.buttons & 1) ? 'mouse' : e.pointerId;
  }

  private capture(id: number): void {
    try {
      this.host.svg.setPointerCapture(id);
    }
    catch {
      /* the pointer is gone: nothing to capture */
    }
  }

  private setSpace(down: boolean): void {
    this.spaceDown = down;
    this.host.svg.classList.toggle('space', down);
  }

  private gesture(): Gesture {
    return gestureOf([...this.pointers.values()]);
  }

  private onWheel(e: WheelEvent): void {
    const { host } = this;
    e.preventDefault();
    host.markTouched();
    const vp = host.viewport();
    if (e.ctrlKey || e.metaKey) { // ctrl/cmd + wheel, and trackpad pinch (reported as ctrl+wheel)
      const [x, y] = this.local(e);
      // a mouse notch reports +-100, a pinch many small deltas: clamp so a notch is about 1.3x
      host.applyViewport(zoomAt(vp, Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) * 0.006), x, y));
    }
    else { // two-finger scroll pans
      host.applyViewport(panBy(vp, e.shiftKey ? -e.deltaY : -e.deltaX, e.shiftKey ? 0 : -e.deltaY));
    }
  }

  private startPan(e: PointerEvent): void {
    this.pointers.set(this.key(e), this.local(e));
    this.capture(e.pointerType === 'mouse' ? this.downId : e.pointerId);
    this.last = this.gesture();
    this.host.svg.classList.add('panning');
  }

  // -- node dragging --

  private updateDrag(): void {
    const { drag, host } = this;
    if (!drag) {
      return;
    }
    const [lx, ly] = drag.pos;
    host.ghost.style.transform = `translate(${lx + 14}px, ${ly + 14}px)`;
    drag.target = dropTarget(host.tree()!, host.result()!, drag.id, this.toWorld(drag.pos));
    host.indicatorLayer.replaceChildren(...(drag.target ? [indicatorShape(drag.target)] : []));
    const refused = drag.target && !drag.target.ok;
    host.tip.hidden = !refused;
    if (refused) {
      host.tip.textContent = drag.target!.reason ?? '';
      host.tip.style.transform = `translate(${lx + 14}px, ${ly + 44}px)`;
    }
  }

  // while dragging near an edge the chart scrolls on its own, so far-away targets stay reachable
  private readonly autoPan = (): void => {
    const { drag, host } = this;
    if (!drag?.active) {
      return;
    }
    const { w, h } = host.size();
    const [x, y] = drag.pos;
    const edge = 48;
    const dx = x < edge ? 12 : x > w - edge ? -12 : 0;
    const dy = y < edge ? 12 : y > h - edge ? -12 : 0;
    if (dx || dy) {
      host.applyViewport(panBy(host.viewport(), dx, dy));
      this.updateDrag();
    }
    drag.raf = requestAnimationFrame(this.autoPan);
  };

  private activateDrag(): void {
    const { drag, host } = this;
    if (!drag || drag.active) {
      return;
    }
    if (drag.id === host.tree()!.rootId) { // the project root cannot move
      this.drag = null;
      return;
    }
    drag.active = true;
    this.capture(this.downId);
    host.setDragId(drag.id);
    this.moved = true;
    host.select(drag.id, { scrollIntoView: false });
    host.ghost.textContent = node(host.tree()!, drag.id).name;
    host.ghost.hidden = false;
    host.svg.classList.add('dragging');
    this.updateDrag();
    drag.raf = requestAnimationFrame(this.autoPan);
  }

  private endDrag({ drop }: { drop: boolean }): void {
    const { drag, host } = this;
    if (!drag) {
      return;
    }
    clearTimeout(drag.timer);
    cancelAnimationFrame(drag.raf!);
    this.drag = null;
    if (!drag.active) {
      return;
    }
    this.justDragged = true;
    host.setDragId(null);
    host.ghost.hidden = true;
    host.tip.hidden = true;
    host.indicatorLayer.replaceChildren();
    host.svg.classList.remove('dragging');
    host.refresh();
    if (drop && drag.target) {
      this.drop(drag.id, drag.target);
    }
  }

  private drop(id: string, target: DropTarget): void {
    if (!target.ok) {
      this.host.onRefused?.(target.reason ?? '');
    }
    else if (!target.noop) {
      this.host.onDrop?.(id, target);
    }
  }

  // -- pointer --

  private onPointerDown(e: PointerEvent): void {
    this.host.svg.focus({ preventScroll: true });
    this.downId = e.pointerId;
    this.moved = false;
    if (this.justDragged) {
      this.justDragged = false;
      this.host.notify();
    }
    if (this.drag) { // a second finger cancels a drag
      this.endDrag({ drop: false });
    }
    const id = idOf(e.target);
    if (e.pointerType === 'mouse') {
      this.mouseDown(e, id);
    }
    else if (id && !this.pointers.size) { // touch: rest on a node to drag it, move at once to pan
      this.drag = { id, pointerId: this.key(e), x0: e.clientX, y0: e.clientY, touch: true, active: false,
        pos: this.local(e) };
      this.drag.timer = setTimeout(() => this.activateDrag(), LONG_PRESS);
    }
    else {
      this.startPan(e);
    }
  }

  private mouseDown(e: PointerEvent, id: string | undefined): void {
    if (e.button !== 0) {
      return;
    }
    this.mouseHeld = true;
    if (id && !this.spaceDown) { // a press on a node may become a drag; a plain click selects it
      this.drag = { id, pointerId: this.key(e), x0: e.clientX, y0: e.clientY, touch: false, active: false,
        pos: this.local(e) };
      return; // no pointer capture yet: a plain click must still reach the node
    }
    this.startPan(e);
  }

  private onPointerMove(e: PointerEvent): void {
    const { drag } = this;
    if (drag && drag.pointerId === this.key(e)) {
      this.moveDrag(drag, e);
    }
    else if (this.pointers.has(this.key(e))) {
      this.movePan(e);
    }
  }

  private moveDrag(drag: DragState, e: PointerEvent): void {
    drag.pos = this.local(e);
    if (drag.active) {
      this.updateDrag();
      return;
    }
    const dist = Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0);
    if (!drag.touch && dist > DRAG_THRESHOLD) {
      if (drag.id === this.host.tree()!.rootId) { // the project root cannot move: grabbing it pans the view
        this.drag = null;
        this.startPan(e);
      }
      else {
        this.activateDrag();
      }
    }
    else if (drag.touch && dist > 8) { // finger moved before the long press: it is a pan
      clearTimeout(drag.timer);
      this.drag = null;
      this.startPan(e);
    }
  }

  private movePan(e: PointerEvent): void {
    const { host } = this;
    this.pointers.set(this.key(e), this.local(e));
    const g = this.gesture();
    const last = this.last!;
    let next = panBy(host.viewport(), g.mx - last.mx, g.my - last.my);
    if (this.pointers.size > 1 && last.d > 0) {
      next = zoomAt(next, g.d / last.d, g.mx, g.my);
    }
    if (Math.abs(g.mx - last.mx) + Math.abs(g.my - last.my) > 0) {
      this.moved = true;
      host.markTouched();
    }
    this.last = g;
    host.applyViewport(next);
  }

  private endPointer(e: PointerEvent, cancelled: boolean): void {
    if (e.pointerType === 'mouse') {
      this.mouseHeld = false;
    }
    if (this.drag && this.drag.pointerId === this.key(e)) {
      this.endDrag({ drop: !cancelled });
      return;
    }
    if (!this.pointers.delete(this.key(e))) {
      return;
    }
    this.last = this.pointers.size ? this.gesture() : null;
    if (!this.pointers.size) {
      this.host.svg.classList.remove('panning');
    }
  }

  private onClick(e: MouseEvent): void {
    if (this.moved) {
      this.moved = false;
      return;
    }
    const chev = (e.target as Element).closest<SVGElement>('[data-chevron]');
    if (chev) {
      this.host.onToggleCollapse?.(chev.dataset['chevron']!);
      return;
    }
    const id = idOf(e.target);
    this.host.select(id ?? null, { scrollIntoView: !!id });
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.key === ' ') {
      this.setSpace(true);
      e.preventDefault();
      return;
    }
    if (e.key === 'Escape' && this.drag?.active) {
      this.endDrag({ drop: false });
      return;
    }
    if (this.host.selected()) { // with a selection the arrows belong to node navigation
      return;
    }
    const step = 60;
    const d = ({ ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step],
      ArrowDown: [0, -step] } as Record<string, [number, number] | undefined>)[e.key];
    if (d) {
      e.preventDefault();
      this.host.applyViewport(panBy(this.host.viewport(), ...d));
    }
  }
}
