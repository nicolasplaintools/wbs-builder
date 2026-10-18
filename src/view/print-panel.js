// In-page print panel (not the browser's print dialog): options, a live sheet-grid preview over the
// chart, readability warnings, and the PDF download.
import { printHeading, pdfFileName, unsupportedNames, isoDate } from '../print/meta.js';
import { CONTENT, buildPrintModel } from '../print/svg.js';
import { MAX_PERCENT, MAX_SHEETS_WIDE, MIN_PERCENT, MIN_TEXT_PT, PAPERS, defaultScale, plan, suggestSheetsWide } from '../print/tiling.js';
import { node } from '../model/tree.js';

const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
};

const select = (name, options, value) => {
  const s = h('select', { name }, ...options.map(([v, label]) => h('option', { value: v }, label)));
  s.value = value;
  return s;
};

export function createPrintPanel(container, { chart, getContext }) {
  const o = { scope: 'whole', content: 'full', paper: 'A4', orientation: 'landscape', scaleMode: 'fit', sheetsWide: 1, percent: 100, overlap: 5 };
  let open = false;
  let busy = false;

  const scopeWhole = h('input', { type: 'radio', name: 'scope', value: 'whole' });
  const scopeBranch = h('input', { type: 'radio', name: 'scope', value: 'branch' });
  const branchLabel = h('span', {}, 'This branch');
  const content = select('content', Object.entries(CONTENT).map(([k, v]) => [k, v.label]), o.content);
  const paper = select('paper', Object.keys(PAPERS).map((p) => [p, p]), o.paper);
  const orientation = select('orientation', [['landscape', 'Landscape'], ['portrait', 'Portrait']], o.orientation);
  const modeFit = h('input', { type: 'radio', name: 'scaleMode', value: 'fit' });
  const modeFixed = h('input', { type: 'radio', name: 'scaleMode', value: 'fixed' });
  const sheetsWide = h('input', { type: 'number', name: 'sheetsWide', min: '1', max: String(MAX_SHEETS_WIDE), step: '1', 'aria-label': 'Sheets wide' });
  const percent = h('input', { type: 'number', name: 'percent', min: String(MIN_PERCENT), max: String(MAX_PERCENT), step: '5', 'aria-label': 'Scale percent' });
  const overlap = select('overlap', [[0, '0 mm'], [5, '5 mm'], [10, '10 mm']], o.overlap);
  const summary = h('p', { class: 'print-summary', 'aria-live': 'polite' });
  const warnings = h('div', { class: 'print-warnings' });
  const status = h('p', { class: 'print-status', 'aria-live': 'polite' });
  const create = h('button', { type: 'submit' }, 'Create PDF');
  const close = h('button', { type: 'button' }, 'Close');

  const row = (label, ...controls) => h('label', { class: 'row' }, h('span', {}, label), ...controls);
  const panel = h('form', { class: 'print-panel', role: 'region', 'aria-label': 'Print to PDF' },
    h('h2', {}, 'Print to PDF'),
    h('div', { class: 'row' }, h('span', {}, 'Print'),
      h('label', { class: 'inline' }, scopeWhole, ' Whole chart'),
      h('label', { class: 'inline' }, scopeBranch, ' ', branchLabel)),
    row('Content', content),
    row('Paper', paper, orientation),
    h('div', { class: 'row' }, h('span', {}, 'Scale'),
      h('label', { class: 'inline' }, modeFit, ' Fit to ', sheetsWide, ' sheets wide'),
      h('label', { class: 'inline' }, modeFixed, ' Fixed ', percent, ' %')),
    row('Overlap', overlap),
    summary, warnings,
    h('div', { class: 'actions' }, create, close),
    status);
  panel.hidden = true;
  container.append(panel);

  const selectedElement = () => {
    const { tree, selected } = getContext();
    return selected && node(tree, selected).type === 'element' ? selected : null;
  };

  const rootId = () => {
    const { tree } = getContext();
    return o.scope === 'branch' && selectedElement() ? selectedElement() : tree.rootId;
  };

  function readControls() {
    o.scope = scopeBranch.checked ? 'branch' : 'whole';
    o.content = content.value;
    o.paper = paper.value;
    o.orientation = orientation.value;
    o.scaleMode = modeFixed.checked ? 'fixed' : 'fit';
    o.sheetsWide = Number(sheetsWide.value) || 1;
    o.percent = Number(percent.value) || 100;
    o.overlap = Number(overlap.value);
  }

  function writeControls() {
    scopeWhole.checked = o.scope === 'whole';
    scopeBranch.checked = o.scope === 'branch';
    content.value = o.content;
    paper.value = o.paper;
    orientation.value = o.orientation;
    modeFit.checked = o.scaleMode === 'fit';
    modeFixed.checked = o.scaleMode === 'fixed';
    sheetsWide.value = o.sheetsWide;
    percent.value = o.percent;
    overlap.value = o.overlap;
    sheetsWide.disabled = o.scaleMode !== 'fit';
    percent.disabled = o.scaleMode !== 'fixed';
  }

  const scaleOpt = () => (o.scaleMode === 'fit' ? { mode: 'fit', sheetsWide: o.sheetsWide } : { mode: 'fixed', percent: o.percent });

  // recompute the plan, the summary, the warnings and the preview over the chart
  function update() {
    if (!open) return;
    const ctx = getContext();
    const sel = selectedElement();
    scopeBranch.disabled = !sel;
    branchLabel.textContent = sel ? `This branch (${node(ctx.tree, sel).name})` : 'This branch (select an element)';
    if (o.scope === 'branch' && !sel) o.scope = 'whole';
    writeControls();

    const root = rootId();
    const model = buildPrintModel(ctx.tree, { rootId: root, content: o.content, measureText: ctx.measureText });
    const pl = plan({ bounds: model.bounds, paper: o.paper, orientation: o.orientation, scale: scaleOpt(), overlapMm: o.overlap });
    summary.textContent = `${pl.label} · smallest text ${pl.minTextPt.toFixed(1)} pt`;

    warnings.replaceChildren();
    if (pl.tooSmall) {
      const warn = h('p', { class: 'warn' }, `Text would print at ${pl.minTextPt.toFixed(1)} pt, under the ${MIN_TEXT_PT} pt minimum. `);
      const n = suggestSheetsWide({ bounds: model.bounds, paper: o.paper, orientation: o.orientation, overlapMm: o.overlap });
      if (n) {
        const b = h('button', { type: 'button' }, `Fit to ${n} sheets wide`);
        b.addEventListener('click', () => { o.scaleMode = 'fit'; o.sheetsWide = n; update(); });
        warn.append('More sheets keep it readable: ', b);
      } else warn.append('Use a larger paper, or print one branch.');
      warnings.append(warn);
    }
    const bad = unsupportedNames(ctx.tree, root);
    if (bad.length) {
      warnings.append(h('p', { class: 'warn' }, `${bad.length} name${bad.length === 1 ? '' : 's'} (${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ', …' : ''}) use characters outside Latin scripts; the PDF cannot show them in v1.`));
    }

    // the sheet grid over the chart; a branch is drawn from where its root sits on screen
    const here = chart.layout?.nodes.get(root);
    const there = model.result.nodes.get(root);
    const dx = o.scope === 'branch' && here && there ? here.x - there.x : 0;
    const dy = o.scope === 'branch' && here && there ? here.y - there.y : 0;
    chart.setPreview({ tiles: pl.tiles.map((t) => ({ ...t.world, label: t.label })), dx, dy });
  }

  panel.addEventListener('input', () => { readControls(); update(); });
  panel.addEventListener('change', () => { readControls(); update(); });
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') api.close(); });
  close.addEventListener('click', () => api.close());

  panel.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    readControls();
    const ctx = getContext();
    const root = rootId();
    busy = true;
    create.disabled = true;
    status.className = 'print-status';
    status.textContent = 'Preparing…';
    try {
      const { exportPdf } = await import('../print/pdf.js');
      const date = new Date();
      const { blob, sheets, timings } = await exportPdf({
        tree: ctx.tree, rootId: root, content: o.content, paper: o.paper, orientation: o.orientation, scale: scaleOpt(), overlapMm: o.overlap,
        measureText: ctx.measureText, title: printHeading(ctx.tree, root), date: isoDate(date),
        onProgress: (i, n) => { status.textContent = `Sheet ${i} of ${n}…`; },
      });
      const a = Object.assign(h('a'), { href: URL.createObjectURL(blob), download: pdfFileName(ctx.projectName, date) });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      status.textContent = `Created ${a.download} (${sheets} sheet${sheets === 1 ? '' : 's'}).`;
      console.debug('pdf timings (ms)', Object.fromEntries(Object.entries(timings).map(([k, v]) => [k, Math.round(v)])));
    } catch (err) {
      status.className = 'print-status error';
      status.textContent = `Could not create the PDF: ${err.message}`;
    } finally {
      busy = false;
      create.disabled = false;
    }
  });

  const api = {
    // scope 'branch' prints the selected element and everything visible below it
    open({ scope = 'whole' } = {}) {
      const ctx = getContext();
      const wasOpen = open;
      open = true;
      panel.hidden = false;
      o.scope = scope === 'branch' && selectedElement() ? 'branch' : 'whole';
      if (!wasOpen) {
        const model = buildPrintModel(ctx.tree, { rootId: rootId(), content: o.content, measureText: ctx.measureText });
        const d = defaultScale({ bounds: model.bounds, paper: o.paper, orientation: o.orientation, overlapMm: o.overlap });
        o.scaleMode = d.mode;
        if (d.mode === 'fit') o.sheetsWide = d.sheetsWide; else o.percent = d.percent;
      }
      status.textContent = '';
      update();
      paper.focus();
    },
    close() {
      open = false;
      panel.hidden = true;
      chart.setPreview(null);
      chart.focus();
    },
    // the chart or the selection changed while the panel is open
    refresh() { update(); },
    get isOpen() { return open; },
  };
  return api;
}
