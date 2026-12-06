// In-page print panel (not the browser's print dialog): options, a live sheet-grid preview over the
// chart, readability warnings, and the PDF download.
import { printHeading, pdfFileName, unsupportedNames, isoDate } from '../engine/meta/meta.js';
import { buildPrintModel, type ContentKind, type PrintModel } from '../engine/drawing/svg.js';
import { riskRows } from '../engine/risk-rows.js';
import { LARGE_SHEETS, defaultScale, plan, suggestSheetsWide, type Orientation, type Paper, type Plan, type Scale }
  from '../engine/tiling.js';
import { node, type Tree, type View } from '../../model/tree.js';
import type { Chart } from '../../chart/chart.js';
import { h } from '../../ui/dom.js';
import { PanelDragger } from './panel-dragger.js';
import { buildPanel, defaultOptions, type Controls, type PrintOptions } from './print-controls.js';
import { glyphWarnings, manySheetsWarnings, tooSmallWarning } from './print-warnings.js';
import type { Viewport } from '../../chart/viewport.js';
import { ELEM, PLAN } from '../../model/vocab.js';
import { BRANCH, FIT, FIXED, NAMES, WHOLE } from '../engine/words.js';

export interface PrintContext {
  tree: Tree;
  selected: string | null;
  measureText: (s: string) => number;
  projectName: string;
}

class PrintPanel {
  private readonly o: PrintOptions = defaultOptions();
  private readonly panel: HTMLFormElement;
  private readonly c: Controls;
  private readonly dragger: PanelDragger;
  private open = false;
  private busy = false;
  private savedView: Viewport | null = null; // zoom and pan from before a branch was shown alone
  private opener: HTMLElement | null = null; // what had focus before the dialog opened
  private abort: AbortController | null = null;

  constructor(container: HTMLElement, private readonly chart: Chart, private readonly getContext: () => PrintContext) {
    const { panel, c } = buildPanel(this.o);
    this.panel = panel;
    this.c = c;
    container.append(panel);
    this.dragger = new PanelDragger(panel, container);
    window.addEventListener('resize', () => this.dragger.keepInside(this.open));
    chart.subscribe(() => { // selecting a package enables "This branch" and moves the branch preview
      if (this.open) {
        this.update();
      }
    });
    this.bindEvents();
  }

  get isOpen(): boolean {
    return this.open;
  }

  private bindEvents(): void {
    const { panel } = this;
    panel.addEventListener('input', () => this.onOptionsChange());
    panel.addEventListener('change', () => this.onOptionsChange());
    panel.addEventListener('keydown', (e) => this.onKeydown(e));
    this.bindButtons();
  }

  private bindButtons(): void {
    const { panel, c } = this;
    c.close.addEventListener('click', () => this.close());
    c.closeX.addEventListener('click', () => this.close());
    c.cancel.addEventListener('click', () => this.abort?.abort());
    panel.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!this.busy) {
        void this.createPdf();
      }
    });
  }

  private onOptionsChange(): void {
    this.readControls();
    this.update();
  }

  // Tab cycles inside the dialog; Escape closes it and focus goes back to where it was opened from
  private onKeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.stopPropagation();
      this.close();
    }
    else if (e.key === 'Tab') {
      this.wrapTab(e);
    }
  }

  // from the last control Tab goes to the first, and Shift+Tab the other way round
  private wrapTab(e: KeyboardEvent): void {
    const controls = this.panel.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>(
      'input, select, button',
    );
    const items = [...controls].filter((x) => !x.disabled && x.offsetParent !== null);
    if (!items.length) {
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    }
    else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  private restoreView(): void {
    if (this.savedView) {
      this.chart.setViewport(this.savedView);
    }
    this.savedView = null; // always cleared, whether or not there was a view to restore
  }

  private selectedElement(): string | null {
    const { tree, selected } = this.getContext();
    return selected && node(tree, selected).type === ELEM ? selected : null;
  }

  private rootId(): string {
    const { tree } = this.getContext();
    const sel = this.selectedElement();
    return this.o.scope === BRANCH && sel ? sel : tree.rootId;
  }

  private effectiveView(): View {
    return this.o.content === NAMES ? PLAN : this.o.view;
  }

  private scaleOpt(): Scale {
    const { o } = this;
    return o.scaleMode === FIT ? { mode: FIT, sheetsWide: o.sheetsWide } : { mode: FIXED, percent: o.percent };
  }

  private readControls(): void {
    const { o, c } = this;
    o.scope = c.scopeBranch.checked ? BRANCH : WHOLE;
    o.content = c.content.value as ContentKind;
    o.view = c.view.value as View;
    o.paper = c.paper.value as Paper;
    o.orientation = c.orientation.value as Orientation;
    o.scaleMode = c.modeFixed.checked ? FIXED : FIT;
    o.sheetsWide = Number(c.sheetsWide.value) || 1;
    o.percent = Number(c.percent.value) || 100;
    o.overlap = Number(c.overlap.value);
    o.risks = c.risks.checked;
  }

  private writeControls(): void {
    const { o, c } = this;
    c.scopeWhole.checked = o.scope === WHOLE;
    c.scopeBranch.checked = o.scope === BRANCH;
    c.content.value = o.content;
    c.view.value = this.effectiveView();
    c.view.disabled = o.content === NAMES; // names and codes only carry no figures
    c.paper.value = o.paper;
    c.orientation.value = o.orientation;
    c.modeFit.checked = o.scaleMode === FIT;
    c.modeFixed.checked = o.scaleMode === FIXED;
    c.sheetsWide.value = String(o.sheetsWide);
    c.percent.value = String(o.percent);
    c.overlap.value = String(o.overlap);
    c.risks.checked = o.risks;
    c.sheetsWide.disabled = o.scaleMode !== FIT;
    c.percent.disabled = o.scaleMode !== FIXED;
  }

  // "This branch" needs a selected package; without one the scope falls back to the whole chart
  private syncScope(ctx: PrintContext): void {
    const { o, c } = this;
    const sel = this.selectedElement();
    c.scopeBranch.disabled = !sel;
    c.branchLabel.textContent = sel ? `This branch (${node(ctx.tree, sel).name})` : 'This branch (select a package)';
    c.branchLabel.title = c.branchLabel.textContent;
    if (o.scope === BRANCH && !sel) {
      o.scope = WHOLE;
    }
    this.writeControls();
  }

  // a branch is shown fitted; the view you had before comes back with the whole chart
  private showScope(root: string): void {
    const { chart, o } = this;
    if (o.scope === BRANCH && !this.savedView) {
      this.savedView = chart.viewport;
    }
    if (chart.setViewRoot(o.scope === BRANCH ? root : null)) {
      if (o.scope === BRANCH) {
        chart.fit();
      }
      else {
        this.restoreView();
      }
    }
  }

  private renderWarnings(pl: Plan, model: PrintModel, ctx: PrintContext, root: string): void {
    const { warnings } = this.c;
    warnings.replaceChildren();
    if (pl.tooSmall) {
      warnings.append(this.readabilityWarning(pl, model));
    }
    this.showSheetCount(pl.count);
    warnings.append(...manySheetsWarnings(pl.count), ...glyphWarnings(unsupportedNames(ctx.tree, root)));
  }

  private readabilityWarning(pl: Plan, model: PrintModel): HTMLElement {
    const { o } = this;
    const sheetsWide = suggestSheetsWide({ bounds: model.bounds, paper: o.paper, orientation: o.orientation,
      overlapMm: o.overlap });
    return tooSmallWarning(pl, sheetsWide, (n) => {
      o.scaleMode = FIT;
      o.sheetsWide = n;
      this.update();
    });
  }

  // a very large print says how many sheets on the button itself
  private showSheetCount(count: number): void {
    const { create } = this.c;
    // only when it changed: replacing the label's text node between a press and its release cancels the click in WebKit
    const label = count > LARGE_SHEETS ? `Create PDF (${count} sheets)` : 'Create PDF';
    if (create.textContent !== label) {
      create.textContent = label;
    }
  }

  // recompute the plan, the summary, the warnings and the preview over the chart
  private update(): void {
    if (!this.open) {
      return;
    }
    const ctx = this.getContext();
    this.syncScope(ctx);
    const root = this.rootId();
    this.showScope(root);
    this.syncRisks(ctx, root);
    const { model, pl } = this.planSheets(ctx, root);
    this.c.summary.textContent = `${pl.label} · smallest text ${pl.minTextPt.toFixed(1)} pt`;
    this.renderWarnings(pl, model, ctx, root);
    this.showSheetGrid(pl);
  }

  // the checkbox for risks is offered only when what is printed has some
  private syncRisks(ctx: PrintContext, root: string): void {
    const n = riskRows(ctx.tree, root).length;
    this.c.risks.disabled = n === 0;
    this.c.risksText.textContent = n ? `Include risks (${n})` : 'Include risks (none here)';
  }

  private withRisks(ctx: PrintContext, root: string): boolean {
    return this.o.risks && riskRows(ctx.tree, root).length > 0;
  }

  private planSheets(ctx: PrintContext, root: string): { model: PrintModel; pl: Plan } {
    const { o } = this;
    const model = buildPrintModel(ctx.tree, { rootId: root, content: o.content, view: this.effectiveView(),
      risks: this.withRisks(ctx, root), measureText: ctx.measureText });
    const pl = plan({ bounds: model.bounds, paper: o.paper, orientation: o.orientation, scale: this.scaleOpt(),
      overlapMm: o.overlap });
    return { model, pl };
  }

  // the sheet grid over the chart; a branch is shown alone, laid out exactly as it prints
  private showSheetGrid(pl: Plan): void {
    this.chart.setPreview({ tiles: pl.tiles.map((t) => ({ ...t.world, label: t.label })), dx: 0, dy: 0 });
  }

  private setBusy(busy: boolean): void {
    this.busy = busy;
    this.c.cancel.hidden = !busy;
    this.c.create.disabled = busy;
    if (busy) {
      this.abort = new AbortController();
      this.c.status.className = 'print-status';
      this.c.status.textContent = 'Preparing…';
    }
    else {
      this.abort = null;
    }
  }

  private async createPdf(): Promise<void> {
    this.readControls();
    const ctx = this.getContext();
    const root = this.rootId();
    this.setBusy(true);
    try {
      await this.exportAndDownload(ctx, root);
    }
    catch (err) {
      this.showExportError(err as Error);
    }
    finally {
      this.setBusy(false);
    }
  }

  private async exportAndDownload(ctx: PrintContext, root: string): Promise<void> {
    const { o, c } = this;
    const { exportPdf } = await import('../pdf/pdf.js');
    const date = new Date();
    const { blob, sheets, riskPages, timings } = await exportPdf({
      tree: ctx.tree, rootId: root, content: o.content, view: this.effectiveView(), risks: this.withRisks(ctx, root),
      paper: o.paper,
      orientation: o.orientation, scale: this.scaleOpt(), overlapMm: o.overlap, measureText: ctx.measureText,
      title: printHeading(ctx.tree, root), date: isoDate(date), signal: this.abort!.signal,
      onProgress: (i, n) => {
        c.status.textContent = `Sheet ${i} of ${n}…`;
      },
    });
    const name = this.download(blob, pdfFileName(ctx.projectName, date, this.effectiveView()));
    const pages = riskPages ? ` and ${riskPages} risk page${riskPages === 1 ? '' : 's'}` : '';
    c.status.textContent = `Created ${name} (${sheets} sheet${sheets === 1 ? '' : 's'}${pages}).`;
    console.debug('pdf timings (ms)',
      Object.fromEntries(Object.entries(timings).map(([k, v]) => [k, Math.round(v)])));
  }

  // -> the file name the browser was given
  private download(blob: Blob, fileName: string): string {
    const a = Object.assign(h('a'), { href: URL.createObjectURL(blob), download: fileName });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    return a.download;
  }

  private showExportError(err: Error): void {
    const { status } = this.c;
    if (err.name === 'AbortError') {
      status.textContent = 'Cancelled. No file was created.';
      return;
    }
    status.className = 'print-status error';
    status.textContent = `Could not create the PDF: ${err.message}`;
  }

  // the scale a fresh dialog starts with: fit when the chart is big, else a fixed percent
  private chooseDefaultScale(ctx: PrintContext): void {
    const { o } = this;
    const model = buildPrintModel(ctx.tree,
      { rootId: this.rootId(), content: o.content, measureText: ctx.measureText });
    const d = defaultScale({ bounds: model.bounds, paper: o.paper, orientation: o.orientation,
      overlapMm: o.overlap });
    o.scaleMode = d.mode;
    if (d.mode === FIT) {
      o.sheetsWide = d.sheetsWide;
    }
    else {
      o.percent = d.percent;
    }
  }

  // scope 'branch' prints the selected package and everything visible below it
  openPanel({ scope = WHOLE } = {}): void {
    const ctx = this.getContext();
    const wasOpen = this.open;
    this.show(wasOpen);
    this.o.scope = scope === BRANCH && this.selectedElement() ? BRANCH : WHOLE;
    if (!wasOpen) {
      this.startOptions(ctx);
    }
    this.c.status.textContent = '';
    this.update();
    this.chart.refresh(); // the action bar steps aside
    this.c.paper.focus();
  }

  private show(wasOpen: boolean): void {
    if (!wasOpen) {
      this.opener = document.activeElement as HTMLElement | null;
    }
    this.open = true;
    this.panel.hidden = false;
  }

  // what a freshly opened dialog starts with
  private startOptions(ctx: PrintContext): void {
    this.o.view = ctx.tree.view; // the view on screen
    this.chooseDefaultScale(ctx);
  }

  close(): void {
    this.open = false;
    this.panel.hidden = true;
    this.clearPreview();
    this.chart.refresh(); // the action bar returns
    this.returnFocus();
  }

  // the sheet grid goes, and a branch shown alone gives way to the whole chart
  private clearPreview(): void {
    this.chart.setPreview(null);
    if (this.chart.setViewRoot(null)) {
      this.restoreView();
    }
  }

  // to where the dialog was opened from, unless that is gone or was in the node's action bar
  private returnFocus(): void {
    const { chart, opener } = this;
    (opener?.isConnected && opener.offsetParent !== null && opener !== document.body
      && !opener.closest('.ctx') ? opener : chart).focus();
    this.opener = null;
  }

  // the chart or the selection changed while the panel is open
  refresh(): void {
    this.update();
  }
}

// `open` is the public name of openPanel (a class cannot have a method and a field both called open)
export interface PrintPanelApi {
  open(options?: { scope?: 'whole' | 'branch' }): void;
  openBranch(): void; // the selected branch only
  close(): void;
  refresh(): void;
  readonly isOpen: boolean;
}

export function createPrintPanel(container: HTMLElement,
  { chart, getContext }: { chart: Chart; getContext: () => PrintContext }): PrintPanelApi {
  const p = new PrintPanel(container, chart, getContext);
  return { open: (options) => p.openPanel(options), openBranch: () => p.openPanel({ scope: BRANCH }),
    close: () => p.close(), refresh: () => p.refresh(),
    get isOpen() {
      return p.isOpen;
    } };
}
