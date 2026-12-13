// Draws one node into its SVG group: the box, the code, the effort line, the progress bar and badge, the name and the
// collapse chevron. chart.ts decides when a node needs redrawing.
import {
  ACTIVITY_BAR, ACTIVITY_INSET, CHEVRON_HEIGHT, ELEMENT_PAD, HEADER_HEIGHT, RESPONSIBLE_HEIGHT, type Placed,
} from '../../layout/layout.js';
import { wrapText } from '../../present/text.js';
import type { Progress, Status } from '../../model/calc/progress.js';
import type { Unit, WbsNode } from '../../model/tree.js';
import { ACT, DONE, ELEM, EST, TODO, WIP } from '../../model/vocab.js';
import { riskLevel } from '../../model/risks.js';
import { el } from '../svg-dom.js';
import { unitFor, type Drawable } from './node-info.js';
import { fmtEffort, fmtElementTotal } from '../../present/format.js';
import {
  barPieces, barRow, collapsedWidth, effortLine, overPill, overrunToken, progressDescription,
  varianceToken,
} from '../../present/progress-format.js';

const LINE_HEIGHT = 17;
const MAX_LINES = 3;
const RESPONSIBLE_SCALE = 11 / 13; // the name of the responsible is set smaller than the node's name
const SMALL_CHAR = 6.4; // approx. glyph width of 11.5 px tabular figures, to place the "incomplete" mark

// status mark: a badge on the top-left corner of the box
function statusMark(status: Status, description: string): SVGGElement | null {
  if (status === TODO) {
    return null;
  }
  const g = el('g', { class: `status-mark ${status}`, transform: 'translate(0 0)' });
  g.append(el('title', {}, description), el('circle', { r: 7 }));
  if (status === WIP) {
    g.append(el('path', { class: 'fill', d: 'M0 -4.5 A4.5 4.5 0 0 1 0 4.5 Z' }));
  }
  else if (status === DONE) {
    g.append(el('path', { class: 'tick', d: 'M-3.5 0.5 L-1 3 L3.5 -2.5' }));
  }
  else {
    g.append(el('text', { y: 3.5, 'text-anchor': 'middle' }, '?'));
  }
  return g;
}

// risk mark: a badge on the top-right corner of the box with the highest open risk score of the branch; its colour
// follows the level and its text is the number, so the colour is not the only signal
function riskMark(score: number, { width, id }: { width: number; id: string }): SVGGElement {
  const level = riskLevel(score);
  const g = el('g', { class: `risk-mark ${level}`, transform: `translate(${width} 0)`, 'data-risk': id, role: 'button',
    'aria-label': `Open the risks, exposure ${score} (${level})` });
  const tip = `Risk exposure ${score} (${level}): the highest open risk here and below. Click to open the risks.`;
  g.append(el('title', {}, tip),
    el('circle', { r: 9 }), el('text', { y: 3.5, 'text-anchor': 'middle' }, String(score)));
  return g;
}

type Measure = ((s: string) => number) | undefined;

export class NodeDrawer {
  private readonly p: Placed;
  private readonly n: WbsNode;
  private readonly info: Drawable['info'];
  private readonly pad: number;
  private readonly unit: Unit;

  constructor(private readonly g: SVGGElement, d: Drawable, private readonly measureText: Measure) {
    this.p = d.p;
    this.n = d.n;
    this.info = d.info;
    this.pad = d.p.kind === ACT ? ACTIVITY_BAR + ELEMENT_PAD : ELEMENT_PAD;
    this.unit = unitFor(d.n, d.info);
  }

  draw(): void {
    const { g, p, n, info } = this;
    const pr = info.progress;
    g.replaceChildren();
    this.appendFrame();
    const totalText = this.appendTotal();
    g.classList.toggle('done', !!pr && p.kind === ACT && pr.status === DONE);
    if (pr && !pr.empty) {
      this.appendProgressBar(pr);
    }
    this.appendStatusBadge();
    if (info.risk !== undefined) {
      g.append(riskMark(info.risk, { width: p.w, id: p.id }));
    }
    if (info.incomplete && p.kind !== ACT && !pr) {
      this.appendIncompleteMark(totalText);
    }
    this.appendNameLines();
    this.appendResponsible();
    if (info.chevron) {
      this.appendChevron(n);
    }
  }

  // the effort text in the header: the Progress view takes the longest line that fits beside the code; a planning
  // package has no activities yet, so in the Plan view it shows only its rough estimate, if it has one
  private totalText(): string {
    const { p, n, info, pad, unit } = this;
    const pr = info.progress;
    if (pr) {
      return effortLine(pr, unit, info.hoursPerDay, p.w - pad - ELEMENT_PAD - (info.code.length + 1) * SMALL_CHAR);
    }
    if (p.kind === ACT) {
      return fmtEffort(n.type === ACT ? n.effort : null);
    }
    return fmtElementTotal(p.kind, info, info.unit, info.hoursPerDay);
  }

  private appendFrame(): void {
    const { g, p, info, pad } = this;
    const isAct = p.kind === ACT;
    g.append(el('rect', { class: 'n-rect', width: p.w, height: p.h, rx: isAct ? 4 : 6 }));
    if (isAct) {
      g.append(el('rect', { class: 'n-bar', width: ACTIVITY_BAR, height: p.h, rx: 1 }));
    }
    g.append(el('text', { class: 'code', x: pad, y: 8 + 11 }, info.code));
  }

  // the effort text in the header, with the progress figures as its tooltip; returns the text
  private appendTotal(): string {
    const { g, p, info } = this;
    const text = this.totalText();
    const total = el('text', { class: 'total', x: p.w - ELEMENT_PAD, y: 8 + 11, 'text-anchor': 'end' }, text);
    if (info.progress) {
      total.append(el('title', {}, progressDescription(info.progress, this.unit, info.hoursPerDay)));
    }
    g.append(total);
    return text;
  }

  // a thin bar along the bottom edge: the plan, the part beyond it, and the share complete
  private appendProgressBar(pr: Progress): void {
    const { g, p, pad, unit, info } = this;
    const w = p.w - pad - ELEMENT_PAD;
    const pieces = barPieces(pr, w);
    for (const q of pieces) {
      const [y, h] = barRow(q, pieces.length, this.body);
      const beyond = !q.thin && pieces.length > 1; // the part beyond the plan has a yellow track
      g.append(el('rect', { class: beyond ? 'p-track over' : 'p-track', x: pad + q.x, y, width: q.w, height: h,
        rx: h / 2 }),
      el('rect', { class: 'p-fill', x: pad + q.x, y, width: q.fill, height: h, rx: h / 2 }));
    }
    const marker = varianceToken(pr, unit, info.hoursPerDay);
    if (marker) { // a marker just above the part beyond the plan (or at the bar's end), behind the name
      const kind = overrunToken(pr, unit, info.hoursPerDay) ? 'over' : 'under'; // yellow for any overrun, else green
      const pill = overPill(marker, pieces[1] ?? { x: w, w: 0, fill: 0, thin: false }, pad, w);
      g.append(el('rect', { class: `${kind}-pill`, x: pill.x, y: this.body - 18.5, width: pill.w, height: 11, rx: 3 }),
        el('text', { class: `${kind}-text`, x: pill.x + pill.w / 2, y: this.body - 10, 'text-anchor': 'middle' },
          marker));
    }
  }

  private appendStatusBadge(): void {
    const { g, info, unit } = this;
    const pr = info.progress;
    const badge = pr && statusMark(pr.needsEstimate ? EST : pr.status, progressDescription(pr, unit, info.hoursPerDay));
    if (badge) {
      g.append(badge);
    }
  }

  private appendIncompleteMark(totalText: string): void {
    const cx = this.p.w - ELEMENT_PAD - totalText.length * SMALL_CHAR - 10;
    const mark = el('g', { class: 'incomplete', transform: `translate(${cx} ${8 + 6})` });
    const why = 'Effort is missing below: activities without an estimate (counted as 0) or packages without activities';
    mark.append(el('title', {}, why), el('circle', { r: 6 }), el('text', { y: 3.5, 'text-anchor': 'middle' }, '!'));
    this.g.append(mark);
  }

  private appendNameLines(): void {
    const { g, p, n, pad } = this;
    const textW = p.w - (p.kind === ACT ? ACTIVITY_INSET : 2 * ELEMENT_PAD);
    const lines = wrapText(n.name, textW, this.measureText ?? ((s) => s.length * 6), MAX_LINES);
    lines.forEach((line, i) => {
      g.append(el('text', { class: 'name', x: pad, y: 8 + HEADER_HEIGHT + 2 + i * LINE_HEIGHT + 13 }, line));
    });
  }

  // the box without the strip of the responsible: the progress bar hugs the bottom of this
  private get body(): number {
    return this.p.h - (this.info.responsible ? RESPONSIBLE_HEIGHT : 0);
  }

  // a thin line and the member's name, right-aligned, in the strip at the bottom
  private appendResponsible(): void {
    const { g, p, info, pad } = this;
    const who = info.responsible;
    if (!who) {
      return;
    }
    const measure = this.measureText ?? ((s: string) => s.length * 6);
    const [line] = wrapText(who.name, p.w - pad - ELEMENT_PAD, (s) => measure(s) * RESPONSIBLE_SCALE, 1);
    const name = el('text', { class: 'resp', x: p.w - ELEMENT_PAD, y: this.body + 13, 'text-anchor': 'end' }, line);
    name.append(el('title', {}, who.role ? `${who.name}, ${who.role}` : who.name));
    g.append(el('line', { class: 'resp-line', x1: pad, x2: p.w - ELEMENT_PAD, y1: this.body, y2: this.body }), name);
  }

  private appendChevron(n: WbsNode): void {
    const { g, p } = this;
    const collapsed = n.type === ELEM && n.collapsed;
    const label = collapsed ? `+${p.hidden}` : '−';
    const w = collapsed ? collapsedWidth(label) : CHEVRON_HEIGHT;
    const chev = el('g', {
      class: 'chev',
      'data-chevron': p.id,
      transform: `translate(${p.w / 2} ${p.h + 1 + CHEVRON_HEIGHT / 2})`, // outside the box, below its bottom edge
      role: 'button',
      'aria-label': collapsed ? 'Expand' : 'Collapse',
    });
    chev.append(
      el('rect', { x: -w / 2, y: -CHEVRON_HEIGHT / 2, width: w, height: CHEVRON_HEIGHT, rx: CHEVRON_HEIGHT / 2 }),
      el('text', { y: 4, 'text-anchor': 'middle' }, label),
    );
    g.append(chev);
  }
}
