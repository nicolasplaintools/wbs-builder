// The controls of the print panel: building them, and dragging the panel by its heading. No print logic here.
import { CONTENT, type ContentKind } from '../engine/drawing/svg.js';
import { MAX_PERCENT, MAX_SHEETS_WIDE, MIN_PERCENT, PAPERS, type Orientation, type Paper } from '../engine/tiling.js';
import type { View } from '../../model/tree.js';
import { h } from '../../ui/dom.js';
import { PLAN, PROG } from '../../model/vocab.js';
import { BRANCH, FIT, FIXED, FULL, LAND, PORT, WHOLE } from '../engine/words.js';

export interface PrintOptions {
  scope: 'whole' | 'branch'; content: ContentKind; view: View; paper: Paper; orientation: Orientation;
  scaleMode: 'fit' | 'fixed'; sheetsWide: number; percent: number; overlap: number;
}

export const defaultOptions = (): PrintOptions => ({ scope: WHOLE, content: FULL, view: PLAN, paper: 'A4',
  orientation: LAND, scaleMode: FIT, sheetsWide: 1, percent: 100, overlap: 5 });

const select = (name: string, options: [string | number, string][], value: string | number): HTMLSelectElement => {
  const s = h('select', { name }, ...options.map(([v, label]) => h('option', { value: v }, label)));
  s.value = String(value);
  return s;
};

export interface Controls {
  scopeWhole: HTMLInputElement;
  scopeBranch: HTMLInputElement;
  branchLabel: HTMLElement;
  content: HTMLSelectElement;
  view: HTMLSelectElement;
  paper: HTMLSelectElement;
  orientation: HTMLSelectElement;
  modeFit: HTMLInputElement;
  modeFixed: HTMLInputElement;
  sheetsWide: HTMLInputElement;
  percent: HTMLInputElement;
  overlap: HTMLSelectElement;
  summary: HTMLElement;
  warnings: HTMLElement;
  status: HTMLElement;
  create: HTMLButtonElement;
  close: HTMLButtonElement;
  cancel: HTMLButtonElement;
}

function buildControls(o: PrintOptions): Controls {
  return {
    scopeWhole: h('input', { type: 'radio', name: 'scope', value: WHOLE }),
    scopeBranch: h('input', { type: 'radio', name: 'scope', value: BRANCH }),
    branchLabel: h('span', { class: 'ellipsis' }, 'This branch'),
    content: select('content', Object.entries(CONTENT).map(([k, v]) => [k, v.label]), o.content),
    view: select('view', [[PLAN, 'Plan'], [PROG, 'Progress']], o.view),
    paper: select('paper', Object.keys(PAPERS).map((p) => [p, p]), o.paper),
    orientation: select('orientation', [[LAND, 'Landscape'], [PORT, 'Portrait']], o.orientation),
    modeFit: h('input', { type: 'radio', name: 'scaleMode', value: FIT }),
    modeFixed: h('input', { type: 'radio', name: 'scaleMode', value: FIXED }),
    sheetsWide: h('input', { type: 'number', name: 'sheetsWide', min: '1', max: String(MAX_SHEETS_WIDE), step: '1',
      'aria-label': 'Sheets wide' }),
    percent: h('input', { type: 'number', name: 'percent', min: String(MIN_PERCENT), max: String(MAX_PERCENT),
      step: '5', 'aria-label': 'Scale percent' }),
    overlap: select('overlap', [[0, '0 mm'], [5, '5 mm'], [10, '10 mm']], o.overlap),
    summary: h('p', { class: 'print-summary', 'aria-live': 'polite' }),
    warnings: h('div', { class: 'print-warnings' }),
    status: h('p', { class: 'print-status', 'aria-live': 'polite' }),
    create: h('button', { type: 'submit' }, 'Create PDF'),
    close: h('button', { type: 'button' }, 'Close'),
    cancel: h('button', { type: 'button', hidden: '' }, 'Cancel'),
  };
}

const row = (label: string, ...controls: HTMLElement[]) => h('label', { class: 'row' }, h('span', {}, label),
  h('div', { class: 'opts' }, ...controls));

// a radio and its caption are the label; the number input sits beside it, so a disabled input never swallows the click
const choice = (radio: HTMLElement, caption: string | Node, ...rest: (string | Node)[]) => h('div',
  { class: 'choice' }, h('label', { class: 'inline' }, radio, caption), ...rest);

export function buildPanel(o: PrintOptions): { panel: HTMLFormElement; c: Controls } {
  const c = buildControls(o);
  const panel = h('form', { class: 'print-panel', role: 'region', 'aria-label': 'Print to PDF' },
    h('h2', {}, 'Print to PDF'),
    h('div', { class: 'row', role: 'group', 'aria-label': 'Print' }, h('span', {}, 'Print'),
      h('div', { class: 'opts stack' }, choice(c.scopeWhole, 'Whole chart'), choice(c.scopeBranch, c.branchLabel))),
    row('View', c.view),
    row('Content', c.content),
    row('Paper', c.paper, c.orientation),
    h('div', { class: 'row', role: 'group', 'aria-label': 'Scale' }, h('span', {}, 'Scale'),
      h('div', { class: 'opts stack' },
        choice(c.modeFit, 'Fit to', c.sheetsWide, 'sheets wide'),
        choice(c.modeFixed, 'Fixed', c.percent, '%'))),
    row('Overlap', c.overlap),
    c.summary, c.warnings,
    h('div', { class: 'actions' }, c.create, c.cancel, c.close),
    c.status);
  panel.hidden = true;
  return { panel, c };
}

// drag by the heading; the panel keeps its place for the session and stays inside the canvas
export function makeDraggable(panel: HTMLElement, container: HTMLElement): (isOpen: boolean) => void {
  const heading = panel.querySelector('h2')!;
  heading.title = 'Drag to move';
  const phone = () => matchMedia('(max-width: 720px)').matches; // the panel is a full-width sheet there
  const placeAt = (left: number, top: number): void => {
    const c = container.getBoundingClientRect();
    panel.style.right = 'auto';
    panel.style.left = `${Math.min(Math.max(0, left), Math.max(0, c.width - panel.offsetWidth))}px`;
    panel.style.top = `${Math.min(Math.max(0, top), Math.max(0, c.height - heading.offsetHeight - 16))}px`;
  };
  let grab: { dx: number; dy: number; cx: number; cy: number } | null = null;
  heading.addEventListener('pointerdown', (e) => {
    if (phone() || e.button !== 0) {
      return;
    }
    const p = panel.getBoundingClientRect();
    const c = container.getBoundingClientRect();
    grab = { dx: e.clientX - p.left, dy: e.clientY - p.top, cx: c.left, cy: c.top };
    heading.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  heading.addEventListener('pointermove', (e) => {
    if (grab) {
      placeAt(e.clientX - grab.cx - grab.dx, e.clientY - grab.cy - grab.dy);
    }
  });
  const drop = () => {
    grab = null;
  };
  heading.addEventListener('pointerup', drop);
  heading.addEventListener('pointercancel', drop);
  // the panel stays inside the canvas when the window changes size
  return (isOpen) => {
    if (isOpen && panel.style.left && !phone()) {
      placeAt(parseFloat(panel.style.left), parseFloat(panel.style.top));
    }
  };
}
