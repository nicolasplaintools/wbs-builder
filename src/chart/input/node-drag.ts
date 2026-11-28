// Dragging a node to a new place: from the press that may become a drag, through the name that follows the pointer,
// the drop indicator and the scrolling near an edge, to the drop.
import { node } from '../../model/tree.js';
import { panBy } from '../viewport.js';
import { indicatorShape } from './drop-indicator.js';
import type { DragState } from './drag-state.js';
import { dropTarget, type DropTarget } from './drop.js';
import type { InputHost } from './input-host.js';

const DRAG_THRESHOLD = 5; // px a mouse must travel before a press becomes a drag
const LONG_PRESS = 400; // ms a finger must rest on a node to drag it instead of panning
const TOUCH_SLOP = 8; // px a finger may wander and still count as resting
const EDGE_ZONE = 48; // px from an edge within which a drag scrolls the chart
const EDGE_STEP = 12; // px per frame it scrolls

// which way to scroll for a pointer at `at` along a side `length` long
const edgeStep = (at: number, length: number): number =>
  at < EDGE_ZONE ? EDGE_STEP : at > length - EDGE_ZONE ? -EDGE_STEP : 0;

// what starting a drag changes about the press it grew out of
export interface Press {
  capture: () => void;
  markMoved: () => void;
}

export class NodeDrag {
  justDragged = false; // a drag has just ended: the node's menu stays away until the next press
  private drag: DragState | null = null;

  constructor(private readonly host: InputHost, private readonly press: Press) {}

  get active(): boolean {
    return !!this.drag?.active;
  }

  // is this the pointer that pressed the node?
  follows(pointerId: string | number): boolean {
    return this.drag?.pointerId === pointerId;
  }

  // a press on a node that may still turn into a drag; a finger gets there by resting
  begin(state: DragState): void {
    this.drag = state;
    if (state.touch) {
      state.timer = setTimeout(() => this.activate(), LONG_PRESS);
    }
  }

  // the pressing pointer moved to `pos`; true when the press turns out to be a pan, not a drag
  move(e: PointerEvent, pos: [number, number]): boolean {
    const drag = this.drag!;
    drag.pos = pos;
    if (drag.active) {
      this.update();
      return false;
    }
    const dist = Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0);
    return drag.touch ? this.checkLongPress(drag, dist) : this.checkMouseDrag(drag, dist);
  }

  // the project root cannot move: grabbing it pans the view
  private checkMouseDrag(drag: DragState, dist: number): boolean {
    if (dist <= DRAG_THRESHOLD) {
      return false;
    }
    if (drag.id === this.host.tree()!.rootId) {
      this.drag = null;
      return true;
    }
    this.activate();
    return false;
  }

  // a finger that moves before the long press is panning
  private checkLongPress(drag: DragState, dist: number): boolean {
    if (dist <= TOUCH_SLOP) {
      return false;
    }
    clearTimeout(drag.timer);
    this.drag = null;
    return true;
  }

  private toWorld([x, y]: [number, number]): [number, number] {
    const vp = this.host.viewport();
    return [(x - vp.tx) / vp.scale, (y - vp.ty) / vp.scale];
  }

  private update(): void {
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
      this.update();
    }
  }

  private activate(): void {
    const { drag, host } = this;
    if (!drag || drag.active) {
      return;
    }
    if (drag.id === host.tree()!.rootId) { // the project root cannot move
      this.drag = null;
      return;
    }
    drag.active = true;
    this.press.capture();
    host.setDragId(drag.id);
    this.press.markMoved();
    host.select(drag.id, { scrollIntoView: false });
    this.showDragVisuals(drag.id);
    this.update();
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

  end({ drop }: { drop: boolean }): void {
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
}
