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
const TOUCH_SLOP = 8; // px a finger may wander and still count as resting
const ARROW_PAN = 60; // px one arrow key press scrolls the chart
const ARROWS: Record<string, [number, number] | undefined> = { ArrowLeft: [ARROW_PAN, 0],
  ArrowRight: [-ARROW_PAN, 0], ArrowUp: [0, ARROW_PAN], ArrowDown: [0, -ARROW_PAN] };
const EDGE_ZONE = 48; // px from an edge within which a drag scrolls the chart
const EDGE_STEP = 12; // px per frame it scrolls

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

// which way to scroll for a pointer at `at` along a side `length` long
const edgeStep = (at: number, length: number): number =>
  at < EDGE_ZONE ? EDGE_STEP : at > length - EDGE_ZONE ? -EDGE_STEP : 0;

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
    this.bindWheelAndPointers();
    this.bindClicks();
    this.bindKeys();
  }

  private bindWheelAndPointers(): void {
    const { svg } = this.host;
    svg.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    svg.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    svg.addEventListener('pointermove', (e) => this.onPointerMove(e));
    svg.addEventListener('pointerup', (e) => this.endPointer(e, false));
    svg.addEventListener('pointercancel', (e) => this.endPointer(e, true));
  }

  private bindClicks(): void {
    const { svg } = this.host;
    svg.addEventListener('click', (e) => this.onClick(e));
    svg.addEventListener('dblclick', (e) => {
      const id = idOf(e.target);
      if (id) {
        this.host.onActivate?.(id);
      }
    });
  }

  // space held down turns a drag on a node into a pan
  private bindKeys(): void {
    const { svg } = this.host;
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
    e.preventDefault();
    this.host.markTouched();
    if (e.ctrlKey || e.metaKey) { // ctrl/cmd + wheel, and trackpad pinch (reported as ctrl+wheel)
      this.wheelZoom(e);
    }
    else { // two-finger scroll pans
      this.wheelPan(e);
    }
  }

  private wheelZoom(e: WheelEvent): void {
    const [x, y] = this.local(e);
    // a mouse notch reports +-100, a pinch many small deltas: clamp so a notch is about 1.3x
    const factor = Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) * 0.006);
    this.host.applyViewport(zoomAt(this.host.viewport(), factor, x, y));
  }

  private wheelPan(e: WheelEvent): void {
    this.host.applyViewport(panBy(this.host.viewport(), e.shiftKey ? -e.deltaY : -e.deltaX,
      e.shiftKey ? 0 : -e.deltaY));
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
    this.showRefusal(drag.target, drag.pos);
  }

  // why the node cannot be dropped here, beside the pointer
  private showRefusal(target: DropTarget | null, [lx, ly]: [number, number]): void {
    const { tip } = this.host;
    const refused = target && !target.ok;
    tip.hidden = !refused;
    if (refused) {
      tip.textContent = target.reason ?? '';
      tip.style.transform = `translate(${lx + 14}px, ${ly + 44}px)`;
    }
  }

  // while dragging near an edge the chart scrolls on its own, so far-away targets stay reachable
  private readonly autoPan = (): void => {
    const { drag } = this;
    if (!drag?.active) {
      return;
    }
    this.scrollNearEdge(drag.pos);
    drag.raf = requestAnimationFrame(this.autoPan);
  };

  private scrollNearEdge([x, y]: [number, number]): void {
    const { host } = this;
    const { w, h } = host.size();
    const dx = edgeStep(x, w);
    const dy = edgeStep(y, h);
    if (dx || dy) {
      host.applyViewport(panBy(host.viewport(), dx, dy));
      this.updateDrag();
    }
  }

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
    this.showDragVisuals(drag.id);
    this.updateDrag();
    drag.raf = requestAnimationFrame(this.autoPan);
  }

  // the name that follows the pointer, and the dragging cursor
  private showDragVisuals(id: string): void {
    const { host } = this;
    host.ghost.textContent = node(host.tree()!, id).name;
    host.ghost.hidden = false;
    host.svg.classList.add('dragging');
  }

  private hideDragVisuals(): void {
    const { host } = this;
    host.ghost.hidden = true;
    host.tip.hidden = true;
    host.indicatorLayer.replaceChildren();
    host.svg.classList.remove('dragging');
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
    this.hideDragVisuals();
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
    this.beginPress(e);
    if (this.drag) { // a second finger cancels a drag
      this.endDrag({ drop: false });
    }
    const id = idOf(e.target);
    if (e.pointerType === 'mouse') {
      this.mouseDown(e, id);
    }
    else {
      this.touchDown(e, id);
    }
  }

  // what every new press resets
  private beginPress(e: PointerEvent): void {
    this.host.svg.focus({ preventScroll: true });
    this.downId = e.pointerId;
    this.moved = false;
    if (this.justDragged) {
      this.justDragged = false;
      this.host.notify();
    }
  }

  // a press on a node that may still turn into a drag
  private pendingDrag(e: PointerEvent, id: string, touch: boolean): DragState {
    return { id, pointerId: this.key(e), x0: e.clientX, y0: e.clientY, touch, active: false, pos: this.local(e) };
  }

  // touch: rest on a node to drag it, move at once to pan
  private touchDown(e: PointerEvent, id: string | undefined): void {
    if (id && !this.pointers.size) {
      this.drag = this.pendingDrag(e, id, true);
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
      this.drag = this.pendingDrag(e, id, false);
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
    if (drag.touch) {
      this.checkLongPress(drag, e, dist);
    }
    else if (dist > DRAG_THRESHOLD) {
      this.startMouseDrag(drag, e);
    }
  }

  private startMouseDrag(drag: DragState, e: PointerEvent): void {
    if (drag.id === this.host.tree()!.rootId) { // the project root cannot move: grabbing it pans the view
      this.drag = null;
      this.startPan(e);
    }
    else {
      this.activateDrag();
    }
  }

  // a finger that moves before the long press is panning
  private checkLongPress(drag: DragState, e: PointerEvent, dist: number): void {
    if (dist > TOUCH_SLOP) {
      clearTimeout(drag.timer);
      this.drag = null;
      this.startPan(e);
    }
  }

  private movePan(e: PointerEvent): void {
    this.pointers.set(this.key(e), this.local(e));
    const g = this.gesture();
    const last = this.last!;
    const next = this.followGesture(last, g);
    this.noteMovement(last, g);
    this.last = g;
    this.host.applyViewport(next);
  }

  // one pointer pans; two also zoom as they move apart or together
  private followGesture(last: Gesture, g: Gesture): Viewport {
    const panned = panBy(this.host.viewport(), g.mx - last.mx, g.my - last.my);
    return this.pointers.size > 1 && last.d > 0 ? zoomAt(panned, g.d / last.d, g.mx, g.my) : panned;
  }

  // a press that moved is not a click
  private noteMovement(last: Gesture, g: Gesture): void {
    if (Math.abs(g.mx - last.mx) + Math.abs(g.my - last.my) > 0) {
      this.moved = true;
      this.host.markTouched();
    }
  }

  private endPointer(e: PointerEvent, cancelled: boolean): void {
    if (e.pointerType === 'mouse') {
      this.mouseHeld = false;
    }
    if (this.drag && this.drag.pointerId === this.key(e)) {
      this.endDrag({ drop: !cancelled });
    }
    else {
      this.endPan(e);
    }
  }

  private endPan(e: PointerEvent): void {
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
    if (!this.host.selected()) { // with a selection the arrows belong to node navigation
      this.panByArrow(e);
    }
  }

  private panByArrow(e: KeyboardEvent): void {
    const d = ARROWS[e.key];
    if (d) {
      e.preventDefault();
      this.host.applyViewport(panBy(this.host.viewport(), ...d));
    }
  }
}
