// One node of the print as SVG shapes (source) and texts ({ x, y, size, fill, str, anchor } in chart pixels).
// svg2pdf is slow per <text>, so the PDF draws the texts itself from this list; tileSvg can still include them
// (texts: true) so the SVG alone stays a complete picture.
import { ACTIVITY_BAR, CHEVRON_HEIGHT, ELEMENT_PAD, HEADER_HEIGHT, RESPONSIBLE_HEIGHT }
  from '../../../layout/layout.js';
import type { Progress, Status } from '../../../model/calc/progress.js';
import { riskLevel, type RiskLevel } from '../../../model/risks.js';
import type { Kind } from '../../../model/tree.js';
import { DONE, EST, TODO, WIP } from '../../../model/vocab.js';
import { barPieces, barRow, collapsedWidth, overPill, type BarPiece } from '../../../present/progress-format.js';
import type { PrintNode, PrintText } from './print-types.js';
import { BADGE, EDGE, INK, LINE_HEIGHT, MUTED, RISK_R, RISK_SHIFT, SOFT, num } from './print-style.js';
import { estimateWidth } from '../../../present/width.js';

const RECT_STYLE = {
  project: { fill: '#E6E6E6', stroke: INK, sw: 2 },
  summary: { fill: '#fff', stroke: EDGE, sw: 1.25 },
  workPackage: { fill: '#fff', stroke: EDGE, sw: 2 },
  planningPackage: { fill: 'none', stroke: EDGE, sw: 1.25, dash: '5 3' },
  activity: { fill: '#fff', stroke: SOFT, sw: 1 },
} as Record<Kind, { fill: string; stroke: string; sw: number; dash?: string }>;

// the risk badge in black and white: the level is in the fill (white, gray, black) and the score is always printed
const RISK_FILL: Record<RiskLevel, { fill: string; ink: string }> = {
  low: { fill: '#fff', ink: INK },
  medium: { fill: '#D9D9D9', ink: INK },
  high: { fill: INK, ink: '#fff' },
};

interface TextStyle { size: number; fill: string; anchor?: PrintText['anchor'] }

// the status badge inside the top-left corner of a box (a badge on the corner itself would be cut off at the edge of
// the chart); centred at (5.5, 5.5), clear of the code and the effort line. The "?" text is added by the caller.
function statusShapes(status: Status): string[] {
  if (status === TODO) {
    return [];
  }
  const at = `<g transform="translate(${BADGE} ${BADGE})">`;
  const ring = (fill: string): string => `<circle r="4.5" fill="${fill}" stroke="${INK}" stroke-width="1.25"/>`;
  if (status === WIP) {
    return [at, ring('#fff'), `<path d="M0 -2.8 A2.8 2.8 0 0 1 0 2.8 Z" fill="${INK}"/>`, '</g>'];
  }
  if (status === DONE) {
    return [at, ring(INK), '<path d="M-2.3 0.3 L-0.7 2 L2.3 -1.6" fill="none" stroke="#fff" stroke-width="1.4" '
      + 'stroke-linecap="round" stroke-linejoin="round"/>', '</g>'];
  }
  return [at, ring('#fff'), '</g>'];
}

export class NodeParts {
  private readonly shapes: string[];
  private readonly texts: PrintText[] = [];
  private readonly pad: number;

  constructor(private readonly it: PrintNode) {
    const { p } = it;
    this.pad = it.isAct ? ACTIVITY_BAR + ELEMENT_PAD : ELEMENT_PAD;
    this.shapes = [`<g transform="translate(${num(p.x)} ${num(p.y)})">`, ...this.boxShapes()];
  }

  build(): { shapes: string; texts: PrintText[] } {
    const { it } = this;
    this.nodeTexts();
    if (it.progress && !it.progress.empty) {
      this.progressBarShapes(it.progress);
    }
    this.responsibleStrip();
    if (it.progress) {
      this.statusBadge(it.progress);
    }
    if (it.risk !== undefined) {
      this.riskBadge(it.risk);
    }
    if (it.p.hidden) {
      this.collapsedPill();
    }
    this.shapes.push('</g>');
    return { shapes: this.shapes.join(''), texts: this.texts };
  }

  private text(x: number, y: number, str: string, { size, fill, anchor = 'start' }: TextStyle): void {
    const { p } = this.it;
    this.texts.push({ x: p.x + x, y: p.y + y, size, fill, str, anchor });
  }

  private boxShapes(): string[] {
    const { it } = this;
    const { p } = it;
    const rect = RECT_STYLE[p.kind];
    const dash = rect.dash ? ` stroke-dasharray="${rect.dash}"` : '';
    const out = [`<rect width="${p.w}" height="${p.h}" rx="${it.isAct ? 4 : 6}" fill="${rect.fill}" `
      + `stroke="${rect.stroke}" stroke-width="${rect.sw}"${dash}/>`];
    if (it.isAct) {
      out.push(`<rect width="${ACTIVITY_BAR}" height="${p.h}" fill="${INK}"/>`);
    }
    return out;
  }

  // the code, the effort line, the incomplete mark and the name lines
  private nodeTexts(): void {
    this.headerTexts();
    if (this.it.incomplete) {
      this.incompleteMark();
    }
    this.nameTexts();
  }

  private headerTexts(): void {
    const { it, pad } = this;
    this.text(pad, 19, it.code, { size: 11.5, fill: MUTED });
    if (it.total) {
      this.text(it.p.w - ELEMENT_PAD - this.riskShift(), 19, it.total,
        { size: 11.5, fill: it.isAct ? INK : MUTED, anchor: 'end' });
    }
  }

  // the box without the strip of the responsible: the progress bar hugs the bottom of this
  private get body(): number {
    return this.it.p.h - (this.it.responsible === undefined ? 0 : RESPONSIBLE_HEIGHT);
  }

  // a thin line and the member's name, right-aligned, in the strip at the bottom
  private responsibleStrip(): void {
    const { it, pad } = this;
    if (it.responsible === undefined) {
      return;
    }
    const y = this.body;
    this.shapes.push(`<line x1="${pad}" x2="${num(it.p.w - ELEMENT_PAD)}" y1="${num(y)}" y2="${num(y)}" `
      + `stroke="${SOFT}" stroke-width="0.75"/>`);
    this.text(it.p.w - ELEMENT_PAD, y + 13, it.responsible, { size: 11, fill: MUTED, anchor: 'end' });
  }

  // the room the risk badge takes from the right end of the header
  private riskShift(): number {
    return this.it.risk === undefined ? 0 : RISK_SHIFT;
  }

  private riskBadge(score: number): void {
    const { fill, ink } = RISK_FILL[riskLevel(score)];
    const cx = this.it.p.w - 4 - RISK_R;
    this.shapes.push(`<circle cx="${num(cx)}" cy="13" r="${RISK_R}" fill="${fill}" stroke="${INK}" `
      + 'stroke-width="1"/>');
    this.text(num(cx), 16.2, String(score), { size: 9, fill: ink, anchor: 'middle' });
  }

  private incompleteMark(): void {
    const { p, total } = this.it;
    const cx = p.w - ELEMENT_PAD - this.riskShift() - estimateWidth(total) - 10;
    this.shapes.push(`<circle cx="${num(cx)}" cy="14" r="6" fill="none" stroke="${INK}" stroke-width="1.25"/>`);
    this.text(num(cx), 17.5, '!', { size: 10, fill: INK, anchor: 'middle' });
  }

  private nameTexts(): void {
    const { it, pad } = this;
    const done = !!it.progress && it.isAct && it.progress.status === DONE; // muted, never struck through
    it.lines.forEach((line, i) => {
      this.text(pad, 8 + HEADER_HEIGHT + 2 + i * LINE_HEIGHT + 13, line, { size: 13, fill: done ? MUTED : INK });
    });
  }

  // black and white: outlined pieces with a solid fill
  private progressBarShapes(pr: Progress): void {
    const w = this.it.p.w - this.pad - ELEMENT_PAD;
    const pieces = barPieces(pr, w);
    for (const q of pieces) {
      this.barPiece(q, pieces.length);
    }
    if (this.it.over) {
      this.overMarker(this.it.over, pieces[1] ?? { x: w, w: 0, fill: 0, thin: false }, w);
    }
  }

  private barPiece(q: BarPiece, count: number): void {
    const { pad } = this;
    const [y, h] = barRow(q, count, this.body);
    const track = !q.thin && count > 1 ? '#DDD' : '#fff'; // the part beyond the plan: light gray
    this.shapes.push(`<rect x="${num(pad + q.x)}" y="${y}" width="${num(q.w)}" height="${h}" rx="${h / 2}" `
      + `fill="${track}" stroke="${INK}" stroke-width="0.75"/>`);
    if (q.fill > 0) {
      this.shapes.push(`<rect x="${num(pad + q.x)}" y="${y}" width="${num(q.fill)}" height="${h}" rx="${h / 2}" `
        + `fill="${INK}"/>`);
    }
  }

  // a gray marker above the part beyond the plan (or at the bar's end); the names are drawn over it
  private overMarker(over: string, beyond: BarPiece, w: number): void {
    const pill = overPill(over, beyond, this.pad, w);
    this.shapes.push(`<rect x="${num(pill.x)}" y="${this.body - 18.5}" width="${num(pill.w)}" height="11" rx="3" `
      + 'fill="#C8C8C8"/>');
    this.text(num(pill.x + pill.w / 2), this.body - 10, over, { size: 9, fill: INK, anchor: 'middle' });
  }

  private statusBadge(pr: Progress): void {
    const status = pr.needsEstimate ? EST : pr.status;
    this.shapes.push(...statusShapes(status));
    if (status === EST) {
      this.text(BADGE, BADGE + 2.8, '?', { size: 7.5, fill: INK, anchor: 'middle' });
    }
  }

  // a collapsed node shows how many nodes it hides
  private collapsedPill(): void {
    const { p } = this.it;
    const label = `+${p.hidden}`;
    const w = collapsedWidth(label);
    this.shapes.push(`<rect x="${num(p.w / 2 - w / 2)}" y="${p.h + 1}" width="${w}" height="${CHEVRON_HEIGHT}" rx="7" `
      + `fill="#fff" stroke="${EDGE}" stroke-width="1.25"/>`);
    this.text(num(p.w / 2), p.h + 12, label, { size: 11, fill: INK, anchor: 'middle' });
  }
}
