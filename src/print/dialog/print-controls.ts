// The controls of the print panel and their layout. No print logic here.
import { CONTENT, type ContentKind } from '../engine/drawing/svg.js';
import { MAX_PERCENT, MAX_SHEETS_WIDE, MIN_PERCENT, PAPERS, type Orientation, type Paper } from '../engine/tiling.js';
import type { View } from '../../model/tree.js';
import { h } from '../../ui/dom.js';
import { PLAN, PROG } from '../../model/vocab.js';
import { BRANCH, FIT, FIXED, FULL, LAND, PORT, WHOLE } from '../engine/words.js';
import { msg } from '../../i18n/index.js';

export interface PrintOptions {
  scope: 'whole' | 'branch'; content: ContentKind; view: View; paper: Paper; orientation: Orientation;
  scaleMode: 'fit' | 'fixed'; sheetsWide: number; percent: number; overlap: number;
  risks: boolean; // risk badges and the risk table, when there are risks to print
}

export const defaultOptions = (): PrintOptions => ({ scope: WHOLE, content: FULL, view: PLAN, paper: 'A4',
  orientation: LAND, scaleMode: FIT, sheetsWide: 1, percent: 100, overlap: 5, risks: true });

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
  risks: HTMLInputElement;
  risksText: HTMLElement;
  summary: HTMLElement;
  warnings: HTMLElement;
  status: HTMLElement;
  create: HTMLButtonElement;
  close: HTMLButtonElement;
  cancel: HTMLButtonElement;
  closeX: HTMLButtonElement; // the × beside the heading
}

function buildControls(o: PrintOptions): Controls {
  return {
    scopeWhole: h('input', { type: 'radio', name: 'scope', value: WHOLE }),
    scopeBranch: h('input', { type: 'radio', name: 'scope', value: BRANCH }),
    branchLabel: h('span', { class: 'ellipsis' }, msg.print.branch),
    content: select('content', Object.keys(CONTENT).map((k) => [k, msg.print.contents[k as ContentKind]]), o.content),
    view: select('view', [[PLAN, msg.common.plan], [PROG, msg.common.progress]], o.view),
    paper: select('paper', Object.keys(PAPERS).map((p) => [p, p]), o.paper),
    orientation: select('orientation', [[LAND, msg.print.landscape], [PORT, msg.print.portrait]], o.orientation),
    modeFit: h('input', { type: 'radio', name: 'scaleMode', value: FIT }),
    modeFixed: h('input', { type: 'radio', name: 'scaleMode', value: FIXED }),
    sheetsWide: h('input', { type: 'number', name: 'sheetsWide', min: '1', max: String(MAX_SHEETS_WIDE), step: '1',
      'aria-label': msg.print.sheetsWide }),
    percent: h('input', { type: 'number', name: 'percent', min: String(MIN_PERCENT), max: String(MAX_PERCENT),
      step: '5', 'aria-label': msg.print.percent }),
    overlap: select('overlap', [[0, '0 mm'], [5, '5 mm'], [10, '10 mm']], o.overlap),
    risks: h('input', { type: 'checkbox', name: 'risks' }),
    risksText: h('span', {}, msg.print.includeRisks),
    summary: h('p', { class: 'print-summary', 'aria-live': 'polite' }),
    warnings: h('div', { class: 'print-warnings' }),
    status: h('p', { class: 'print-status', 'aria-live': 'polite' }),
    create: h('button', { type: 'submit' }, msg.print.create),
    close: h('button', { type: 'button' }, msg.common.close),
    closeX: h('button', { type: 'button', class: 'print-x', 'aria-label': msg.common.close,
      title: msg.common.close }, '×'),
    cancel: h('button', { type: 'button', hidden: '' }, msg.common.cancel),
  };
}

const row = (label: string, ...controls: HTMLElement[]) => h('label', { class: 'row' }, h('span', {}, label),
  h('div', { class: 'opts' }, ...controls));

// a radio and its caption are the label; the number input sits beside it, so a disabled input never swallows the click
const choice = (radio: HTMLElement, caption: string | Node, ...rest: (string | Node)[]) => h('div',
  { class: 'choice' }, h('label', { class: 'inline' }, radio, caption), ...rest);

export function buildPanel(o: PrintOptions): { panel: HTMLFormElement; c: Controls } {
  const c = buildControls(o);
  const panel = h('form', { class: 'print-panel', 'aria-label': msg.print.title },
    h('div', { class: 'print-head' }, h('h2', {}, msg.print.title), c.closeX),
    h('div', { class: 'row', role: 'group', 'aria-label': msg.print.group }, h('span', {}, msg.print.group),
      h('div', { class: 'opts stack' }, choice(c.scopeWhole, msg.print.whole),
        choice(c.scopeBranch, c.branchLabel))),
    row(msg.print.view, c.view),
    row(msg.print.content, c.content),
    row(msg.print.paper, c.paper, c.orientation),
    h('div', { class: 'row', role: 'group', 'aria-label': msg.print.scale }, h('span', {}, msg.print.scale),
      h('div', { class: 'opts stack' },
        choice(c.modeFit, msg.print.fitTo, c.sheetsWide, msg.print.sheetsWideAfter),
        choice(c.modeFixed, msg.print.fixed, c.percent, '%'))),
    row(msg.print.overlap, c.overlap),
    h('div', { class: 'row', role: 'group', 'aria-label': msg.common.risks }, h('span', {}, msg.common.risks),
      h('div', { class: 'opts' }, h('label', { class: 'inline' }, c.risks, c.risksText))),
    c.summary, c.warnings,
    h('div', { class: 'actions' }, c.create, c.cancel, c.close),
    c.status);
  panel.hidden = true;
  return { panel, c };
}
