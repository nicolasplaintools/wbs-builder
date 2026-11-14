// In-page print panel (not the browser's print dialog): options, a live sheet-grid preview over the
// chart, readability warnings, and the PDF download.
import { printHeading, pdfFileName, unsupportedNames, isoDate } from '../print/meta.js';
import { CONTENT, buildPrintModel, type ContentKind, type PrintModel } from '../print/svg.js';
import { LARGE_SHEETS, MAX_PERCENT, MAX_SHEETS_WIDE, MIN_PERCENT, MIN_TEXT_PT, PAPERS, defaultScale, plan,
  suggestSheetsWide, type Orientation, type Paper, type Plan, type Scale } from '../print/tiling.js';
import { node, type Tree, type View } from '../model/tree.js';
import type { Chart } from './chart.js';
import { h } from './dom.js';
import type { Viewport } from './viewport.js';

interface PrintOptions {
  scope: 'whole' | 'branch'; content: ContentKind; view: View; paper: Paper; orientation: Orientation;
  scaleMode: 'fit' | 'fixed'; sheetsWide: number; percent: number; overlap: number;
}
export interface PrintContext {
  tree: Tree;
  selected: string | null;
  measureText: (s: string) => number;
  projectName: string;
}

const select = (name: string, options: [string | number, string][], value: string | number): HTMLSelectElement => {
  const s = h('select', { name }, ...options.map(([v, label]) => h('option', { value: v }, label)));
  s.value = String(value);
  return s;
};

export function createPrintPanel(container: HTMLElement,
  { chart, getContext }: { chart: Chart; getContext: () => PrintContext }) {
  const o: PrintOptions = { scope: 'whole', content: 'full', view: 'plan', paper: 'A4', orientation: 'landscape',
    scaleMode: 'fit', sheetsWide: 1, percent: 100, overlap: 5 };
  let open = false;
  let busy = false;
  let savedView: Viewport | null = null; // zoom and pan from before a branch was shown alone
  const restoreView = () => {
    if (savedView) {
      chart.setViewport(savedView);
    }
    savedView = null; // always cleared, whether or not there was a view to restore
  };
  let opener: HTMLElement | null = null; // what had focus before the dialog opened

  const scopeWhole = h('input', { type: 'radio', name: 'scope', value: 'whole' });
  const scopeBranch = h('input', { type: 'radio', name: 'scope', value: 'branch' });
  const branchLabel = h('span', { class: 'ellipsis' }, 'This branch');
  const content = select('content', Object.entries(CONTENT).map(([k, v]) => [k, v.label]), o.content);
  const view = select('view', [['plan', 'Plan'], ['progress', 'Progress']], o.view);
  const paper = select('paper', Object.keys(PAPERS).map((p) => [p, p]), o.paper);
  const orientation = select('orientation', [['landscape', 'Landscape'], ['portrait', 'Portrait']], o.orientation);
  const modeFit = h('input', { type: 'radio', name: 'scaleMode', value: 'fit' });
  const modeFixed = h('input', { type: 'radio', name: 'scaleMode', value: 'fixed' });
  const sheetsWide = h('input',
    { type: 'number', name: 'sheetsWide', min: '1', max: String(MAX_SHEETS_WIDE), step: '1',
      'aria-label': 'Sheets wide' });
  const percent = h('input',
    { type: 'number', name: 'percent', min: String(MIN_PERCENT), max: String(MAX_PERCENT), step: '5',
      'aria-label': 'Scale percent' });
  const overlap = select('overlap', [[0, '0 mm'], [5, '5 mm'], [10, '10 mm']], o.overlap);
  const summary = h('p', { class: 'print-summary', 'aria-live': 'polite' });
  const warnings = h('div', { class: 'print-warnings' });
  const status = h('p', { class: 'print-status', 'aria-live': 'polite' });
  const create = h('button', { type: 'submit' }, 'Create PDF');
  const close = h('button', { type: 'button' }, 'Close');
  const cancel = h('button', { type: 'button', hidden: '' }, 'Cancel');
  let abort: AbortController | null = null;

  const row = (label: string, ...controls: HTMLElement[]) => h('label', { class: 'row' }, h('span', {}, label),
    h('div', { class: 'opts' }, ...controls));
  // a radio and its caption are the label; the number input sits beside it, so a disabled input never swallows the
  // click
  const choice = (radio: HTMLElement, caption: string | Node, ...rest: (string | Node)[]) => h('div',
    { class: 'choice' }, h('label', { class: 'inline' }, radio, caption), ...rest);
  const panel = h('form', { class: 'print-panel', role: 'region', 'aria-label': 'Print to PDF' },
    h('h2', {}, 'Print to PDF'),
    h('div', { class: 'row', role: 'group', 'aria-label': 'Print' }, h('span', {}, 'Print'),
      h('div', { class: 'opts stack' },
        choice(scopeWhole, 'Whole chart'),
        choice(scopeBranch, branchLabel))),
    row('View', view),
    row('Content', content),
    row('Paper', paper, orientation),
    h('div', { class: 'row', role: 'group', 'aria-label': 'Scale' }, h('span', {}, 'Scale'),
      h('div', { class: 'opts stack' },
        choice(modeFit, 'Fit to', sheetsWide, 'sheets wide'),
        choice(modeFixed, 'Fixed', percent, '%'))),
    row('Overlap', overlap),
    summary, warnings,
    h('div', { class: 'actions' }, create, cancel, close),
    status);
  panel.hidden = true;
  container.append(panel);

  // drag by the heading; the panel keeps its place for the session and stays inside the canvas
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
  window.addEventListener('resize', () => {
    if (open && panel.style.left && !phone()) {
      placeAt(parseFloat(panel.style.left), parseFloat(panel.style.top));
    }
  });

  const selectedElement = () => {
    const { tree, selected } = getContext();
    return selected && node(tree, selected).type === 'element' ? selected : null;
  };

  const rootId = (): string => {
    const { tree } = getContext();
    const sel = selectedElement();
    return o.scope === 'branch' && sel ? sel : tree.rootId;
  };

  function readControls() {
    o.scope = scopeBranch.checked ? 'branch' : 'whole';
    o.content = content.value as ContentKind;
    o.view = view.value as View;
    o.paper = paper.value as Paper;
    o.orientation = orientation.value as Orientation;
    o.scaleMode = modeFixed.checked ? 'fixed' : 'fit';
    o.sheetsWide = Number(sheetsWide.value) || 1;
    o.percent = Number(percent.value) || 100;
    o.overlap = Number(overlap.value);
  }

  function writeControls() {
    scopeWhole.checked = o.scope === 'whole';
    scopeBranch.checked = o.scope === 'branch';
    content.value = o.content;
    view.value = effectiveView();
    view.disabled = o.content === 'names'; // names and codes only carry no figures
    paper.value = o.paper;
    orientation.value = o.orientation;
    modeFit.checked = o.scaleMode === 'fit';
    modeFixed.checked = o.scaleMode === 'fixed';
    sheetsWide.value = String(o.sheetsWide);
    percent.value = String(o.percent);
    overlap.value = String(o.overlap);
    sheetsWide.disabled = o.scaleMode !== 'fit';
    percent.disabled = o.scaleMode !== 'fixed';
  }

  const effectiveView = (): View => (o.content === 'names' ? 'plan' : o.view);

  const scaleOpt = (): Scale => (o.scaleMode === 'fit' ? { mode: 'fit', sheetsWide: o.sheetsWide } : { mode: 'fixed',
    percent: o.percent });

  // "This branch" needs a selected package; without one the scope falls back to the whole chart
  function syncScope(ctx: PrintContext): void {
    const sel = selectedElement();
    scopeBranch.disabled = !sel;
    branchLabel.textContent = sel ? `This branch (${node(ctx.tree, sel).name})` : 'This branch (select a package)';
    branchLabel.title = branchLabel.textContent;
    if (o.scope === 'branch' && !sel) {
      o.scope = 'whole';
    }
    writeControls();
  }

  // a branch is shown fitted; the view you had before comes back with the whole chart
  function showScope(root: string): void {
    if (o.scope === 'branch' && !savedView) {
      savedView = chart.viewport;
    }
    if (chart.setViewRoot(o.scope === 'branch' ? root : null)) {
      if (o.scope === 'branch') {
        chart.fit();
      }
      else {
        restoreView();
      }
    }
  }

  function tooSmallWarning(pl: Plan, model: PrintModel): HTMLElement {
    const warn = h('p', { class: 'warn' },
      `Text would print at ${pl.minTextPt.toFixed(1)} pt, under the ${MIN_TEXT_PT} pt minimum. `);
    const n = suggestSheetsWide({ bounds: model.bounds, paper: o.paper, orientation: o.orientation,
      overlapMm: o.overlap });
    if (n) {
      const b = h('button', { type: 'button' }, `Fit to ${n} sheets wide`);
      b.addEventListener('click', () => {
        o.scaleMode = 'fit'; o.sheetsWide = n; update();
      });
      warn.append('More sheets keep it readable: ', b);
    }
    else {
      warn.append('Use a larger paper, or print one branch.');
    }
    return warn;
  }

  function renderWarnings(pl: Plan, model: PrintModel, ctx: PrintContext, root: string): void {
    warnings.replaceChildren();
    if (pl.tooSmall) {
      warnings.append(tooSmallWarning(pl, model));
    }
    // only when it changed: replacing the label's text node between a press and its release cancels the click in WebKit
    const label = pl.count > LARGE_SHEETS ? `Create PDF (${pl.count} sheets)` : 'Create PDF';
    if (create.textContent !== label) {
      create.textContent = label;
    }
    if (pl.count > LARGE_SHEETS) {
      warnings.append(h('p', { class: 'warn' },
        `This will create ${pl.count} sheets, which takes a while and makes a large file. `
        + 'Use fewer sheets wide, a lower scale or one branch to get fewer; you can cancel while it runs.'));
    }
    const bad = unsupportedNames(ctx.tree, root);
    if (bad.length) {
      warnings.append(h('p', { class: 'warn' },
        `${bad.length} name${bad.length === 1 ? '' : 's'} (${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ', …' : ''})`
        + ' use characters the PDF fonts do not have; they would print as blanks.'));
    }
  }

  // recompute the plan, the summary, the warnings and the preview over the chart
  function update() {
    if (!open) {
      return;
    }
    const ctx = getContext();
    syncScope(ctx);
    const root = rootId();
    showScope(root);
    const model = buildPrintModel(ctx.tree, { rootId: root, content: o.content, view: effectiveView(),
      measureText: ctx.measureText });
    const pl = plan({ bounds: model.bounds, paper: o.paper, orientation: o.orientation, scale: scaleOpt(),
      overlapMm: o.overlap });
    summary.textContent = `${pl.label} · smallest text ${pl.minTextPt.toFixed(1)} pt`;
    renderWarnings(pl, model, ctx, root);
    // the sheet grid over the chart; a branch is shown alone, laid out exactly as it prints
    chart.setPreview({ tiles: pl.tiles.map((t) => ({ ...t.world, label: t.label })), dx: 0, dy: 0 });
  }

  // selecting a package enables "This branch" and moves the branch preview
  chart.subscribe(() => {
    if (open) {
      update();
    }
  });
  panel.addEventListener('input', () => {
    readControls(); update();
  });
  panel.addEventListener('change', () => {
    readControls(); update();
  });
  // Tab cycles inside the dialog; Escape closes it and focus goes back to where it was opened from
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation(); api.close(); return;
    }
    if (e.key !== 'Tab') {
      return;
    }
    const controls = panel.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>(
      'input, select, button',
    );
    const items = [...controls].filter((x) => !x.disabled && x.offsetParent !== null);
    if (!items.length) {
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault(); last.focus();
    }
    else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
  });
  close.addEventListener('click', () => api.close());
  cancel.addEventListener('click', () => abort?.abort());

  panel.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!busy) {
      void createPdf();
    }
  });

  async function createPdf(): Promise<void> {
    readControls();
    const ctx = getContext();
    const root = rootId();
    busy = true;
    abort = new AbortController();
    cancel.hidden = false;
    create.disabled = true;
    status.className = 'print-status';
    status.textContent = 'Preparing…';
    try {
      const { exportPdf } = await import('../print/pdf.js');
      const date = new Date();
      const { blob, sheets, timings } = await exportPdf({
        tree: ctx.tree,
        rootId: root,
        content: o.content,
        view: effectiveView(),
        paper: o.paper,
        orientation: o.orientation,
        scale: scaleOpt(),
        overlapMm: o.overlap,
        measureText: ctx.measureText,
        title: printHeading(ctx.tree, root),
        date: isoDate(date),
        signal: abort.signal,
        onProgress: (i, n) => {
          status.textContent = `Sheet ${i} of ${n}…`;
        },
      });
      const a = Object.assign(h('a'),
        { href: URL.createObjectURL(blob), download: pdfFileName(ctx.projectName, date, effectiveView()) });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      status.textContent = `Created ${a.download} (${sheets} sheet${sheets === 1 ? '' : 's'}).`;
      console.debug('pdf timings (ms)',
        Object.fromEntries(Object.entries(timings).map(([k, v]) => [k, Math.round(v)])));
    }
    catch (err) {
      if ((err as Error).name === 'AbortError') {
        status.textContent = 'Cancelled. No file was created.'; return;
      }
      status.className = 'print-status error';
      status.textContent = `Could not create the PDF: ${(err as Error).message}`;
    }
    finally {
      busy = false;
      abort = null;
      cancel.hidden = true;
      create.disabled = false;
    }
  }

  const api = {
    // scope 'branch' prints the selected package and everything visible below it
    open({ scope = 'whole' } = {}) {
      const ctx = getContext();
      const wasOpen = open;
      if (!wasOpen) {
        opener = document.activeElement as HTMLElement | null;
      }
      open = true;
      panel.hidden = false;
      o.scope = scope === 'branch' && selectedElement() ? 'branch' : 'whole';
      if (!wasOpen) {
        o.view = ctx.tree.view; // the view on screen
        const model = buildPrintModel(ctx.tree, { rootId: rootId(), content: o.content, measureText: ctx.measureText });
        const d = defaultScale({ bounds: model.bounds, paper: o.paper, orientation: o.orientation,
          overlapMm: o.overlap });
        o.scaleMode = d.mode;
        if (d.mode === 'fit') {
          o.sheetsWide = d.sheetsWide;
        }
        else {
          o.percent = d.percent;
        }
      }
      status.textContent = '';
      update();
      chart.refresh(); // the action bar steps aside
      paper.focus();
    },
    close() {
      open = false;
      panel.hidden = true;
      chart.setPreview(null);
      if (chart.setViewRoot(null)) {
        restoreView();
      }
      chart.refresh(); // the action bar returns
      (opener?.isConnected && opener.offsetParent !== null && opener !== document.body
        && !opener.closest('.ctx') ? opener : chart).focus();
      opener = null;
    },
    // the chart or the selection changed while the panel is open
    refresh() {
      update();
    },
    get isOpen() {
      return open;
    },
  };
  return api;
}
