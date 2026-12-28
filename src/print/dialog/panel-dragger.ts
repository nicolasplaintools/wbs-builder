// Dragging the print panel by its heading: it keeps its place for the session and stays inside the canvas.
import { msg } from '../../i18n/index.js';

const isPhone = (): boolean => matchMedia('(max-width: 720px)').matches; // the panel is a full-width sheet there

export class PanelDragger {
  private readonly heading: HTMLHeadingElement;
  private grab: { dx: number; dy: number; cx: number; cy: number } | null = null;

  constructor(private readonly panel: HTMLElement, private readonly container: HTMLElement) {
    this.heading = panel.querySelector('h2')!;
    this.heading.title = msg.print.drag;
    this.bind();
  }

  // the panel stays inside the canvas when the window changes size
  keepInside(isOpen: boolean): void {
    const { style } = this.panel;
    if (isOpen && style.left && !isPhone()) {
      this.placeAt(parseFloat(style.left), parseFloat(style.top));
    }
  }

  private bind(): void {
    const { heading } = this;
    heading.addEventListener('pointerdown', (e) => this.start(e));
    heading.addEventListener('pointermove', (e) => this.move(e));
    const drop = () => {
      this.grab = null;
    };
    heading.addEventListener('pointerup', drop);
    heading.addEventListener('pointercancel', drop);
  }

  private start(e: PointerEvent): void {
    if (isPhone() || e.button !== 0) {
      return;
    }
    const p = this.panel.getBoundingClientRect();
    const c = this.container.getBoundingClientRect();
    this.grab = { dx: e.clientX - p.left, dy: e.clientY - p.top, cx: c.left, cy: c.top };
    this.heading.setPointerCapture(e.pointerId);
    e.preventDefault();
  }

  private move(e: PointerEvent): void {
    const { grab } = this;
    if (grab) {
      this.placeAt(e.clientX - grab.cx - grab.dx, e.clientY - grab.cy - grab.dy);
    }
  }

  private placeAt(left: number, top: number): void {
    const { panel, heading } = this;
    const c = this.container.getBoundingClientRect();
    panel.style.right = 'auto';
    panel.style.left = `${Math.min(Math.max(0, left), Math.max(0, c.width - panel.offsetWidth))}px`;
    panel.style.top = `${Math.min(Math.max(0, top), Math.max(0, c.height - heading.offsetHeight - 16))}px`;
  }
}
