// Pointer, wheel and key input of the chart: pan, pinch, wheel zoom, and the presses that node-drag.ts may turn into
// a drag. It knows nothing about drawing; the chart gives it a host to read and change the view.
import { gestureOf, panBy, zoomAt, type Viewport } from '../viewport.js';
import type { DragState } from './drag-state.js';
import type { InputHost } from './input-host.js';
import { NodeDrag } from './node-drag.js';

export type { InputHost } from './input-host.js';

const ARROW_PAN = 60; // px one arrow key press scrolls the chart
const ARROWS: Record<string, [number, number] | undefined> = { ArrowLeft: [ARROW_PAN, 0],
  ArrowRight: [-ARROW_PAN, 0], ArrowUp: [0, ARROW_PAN], ArrowDown: [0, -ARROW_PAN] };
type Gesture = ReturnType<typeof gestureOf>;
const idOf = (target: EventTarget | null): string | undefined =>
  (target as Element).closest<SVGElement>('[data-id]')?.dataset['id'];

export class ChartInput {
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
  private readonly nodeDrag: NodeDrag;

  constructor(private readonly host: InputHost) {
    this.nodeDrag = new NodeDrag(host, {
      capture: () => this.capture(this.downId),
      markMoved: () => {
        this.moved = true;
      },
    });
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
    return this.nodeDrag.active;
  }

  get justDragged(): boolean {
    return this.nodeDrag.justDragged;
  }

  private local(e: { clientX: number; clientY: number }): [number, number] {
    const r = this.host.svg.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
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

  // -- pointer --

  private onPointerDown(e: PointerEvent): void {
    this.beginPress(e);
    this.nodeDrag.end({ drop: false }); // a second finger cancels a drag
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
    if (this.nodeDrag.justDragged) {
      this.nodeDrag.justDragged = false;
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
      this.nodeDrag.begin(this.pendingDrag(e, id, true));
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
      this.nodeDrag.begin(this.pendingDrag(e, id, false));
      return; // no pointer capture yet: a plain click must still reach the node
    }
    this.startPan(e);
  }

  private onPointerMove(e: PointerEvent): void {
    if (this.nodeDrag.follows(this.key(e))) {
      if (this.nodeDrag.move(e, this.local(e))) {
        this.startPan(e);
      }
    }
    else if (this.pointers.has(this.key(e))) {
      this.movePan(e);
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
    if (this.nodeDrag.follows(this.key(e))) {
      this.nodeDrag.end({ drop: !cancelled });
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
    const mark = (e.target as Element).closest<SVGElement>('[data-risk]');
    if (mark) {
      this.host.onRiskClick?.(mark.dataset['risk']!);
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
    if (e.key === 'Escape' && this.nodeDrag.active) {
      this.nodeDrag.end({ drop: false });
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
