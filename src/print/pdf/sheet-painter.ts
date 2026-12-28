// One sheet of the PDF: header, crop marks, neighbour labels, the legend, the shapes through svg2pdf and the texts.
import type { jsPDF } from 'jspdf';
import { svg2pdf } from 'svg2pdf.js';
import type { progressHeading } from '../../present/progress-format.js';
import { tileSvg, tileTexts, type PrintModel, type PrintText, type Rect } from '../engine/drawing/svg.js';
import { MARGIN_MM, rowLetter, type Plan, type Size, type Tile } from '../engine/tiling.js';
import { PdfText, SANS, type Align } from './pdf-text.js';
import { msg } from '../../i18n/index.js';

const ALIGN: Record<PrintText['anchor'], Align> = { start: 'left', middle: 'center', end: 'right' };
const LEGEND_R = 1.3; // radius of the status marks in the legend, mm

export interface SheetCtx {
  doc: jsPDF; model: PrintModel; pl: Plan; size: Size; orientation: 'p' | 'l'; title: string; date: string;
  heading: ReturnType<typeof progressHeading> | undefined;
}

export type Clock = (key: string, t0: number) => void;

export class SheetPainter {
  private readonly text: PdfText;

  constructor(private readonly c: SheetCtx, private readonly clock: Clock) {
    this.text = new PdfText(c.doc);
  }

  // one sheet: furniture, the shapes through svg2pdf, then the texts
  async drawSheet(i: number): Promise<void> {
    const tile = this.c.pl.tiles[i];
    this.startPage(i);
    await this.drawShapes(tile);
    const t0 = performance.now();
    this.drawTexts(tileTexts(this.c.model, tile.world), tile.world);
    this.clock('text', t0);
  }

  // the page with its furniture; the legend goes on the first one of a Progress print
  private startPage(i: number): void {
    const { doc, pl, size } = this.c;
    if (i > 0) {
      doc.addPage([size.w, size.h], this.c.orientation);
    }
    this.drawFurniture(pl.tiles[i]);
    if (this.c.heading && i === 0) {
      this.drawLegend();
    }
  }

  private async drawShapes(tile: Tile): Promise<void> {
    const { doc, model, pl } = this.c;
    let t0 = performance.now();
    const svg = new DOMParser().parseFromString(tileSvg(model, tile.world, { texts: false }),
      'image/svg+xml').documentElement;
    this.clock('svg', t0);
    t0 = performance.now();
    await svg2pdf(svg, doc, { x: MARGIN_MM, y: MARGIN_MM, width: pl.printable.w, height: pl.printable.h });
    this.clock('draw', t0);
  }

  // header, crop marks at the corners of the printable area, and the labels of the neighbouring sheets
  private drawFurniture(t: Tile): void {
    this.c.doc.setTextColor(0);
    this.c.doc.setDrawColor(0);
    this.drawHeader(t);
    this.drawCropMarks();
    this.drawNeighbours(t);
  }

  private drawHeader(t: Tile): void {
    const { doc, size } = this.c;
    const M = MARGIN_MM;
    doc.setFontSize(9);
    const room = size.w - 2 * M - 62;
    this.text.draw(this.text.cut(this.c.title, room, 'bold'), M, 6.5, { face: 'bold' });
    doc.setFontSize(8);
    this.text.draw(msg.sheet.label(t.label, this.c.date), size.w - M, 6.5, { face: 'regular', align: 'right' });
    if (this.c.heading) {
      this.text.draw(this.c.heading, M + 3, 10.4, { face: 'regular' });
    } // clear of the crop mark at the corner
  }

  private drawCropMarks(): void {
    const { doc, pl } = this.c;
    const M = MARGIN_MM;
    const { w: pw, h: ph } = pl.printable;
    doc.setLineWidth(0.2);
    for (const [cx, cy] of [[M, M], [M + pw, M], [M, M + ph], [M + pw, M + ph]]) {
      const dx = cx === M ? -1 : 1;
      const dy = cy === M ? -1 : 1;
      doc.line(cx + dx, cy, cx + dx * 4, cy);
      doc.line(cx, cy + dy, cx, cy + dy * 4);
    }
  }

  // the label of each neighbouring sheet, in the margin on its side
  private drawNeighbours(t: Tile): void {
    const { doc, pl } = this.c;
    const M = MARGIN_MM;
    const { w: pw, h: ph } = pl.printable;
    doc.setFont(SANS, 'normal');
    doc.setFontSize(7);
    const lab = (row: number, col: number): string => `${rowLetter(row)}${col + 1}`;
    if (t.col > 0) {
      doc.text(`< ${lab(t.row, t.col - 1)}`, M - 5, M + ph / 2, { align: 'right' });
    }
    if (t.col < pl.cols - 1) {
      doc.text(`${lab(t.row, t.col + 1)} >`, M + pw + 5, M + ph / 2);
    }
    if (t.row > 0) {
      doc.text(`^ ${lab(t.row - 1, t.col)}`, M + pw / 2, M - 2.5, { align: 'center' });
    }
    if (t.row < pl.rows - 1) {
      doc.text(`v ${lab(t.row + 1, t.col)}`, M + pw / 2, M + ph + 5.5, { align: 'center' });
    }
  }

  // the status marks of the Progress view, in black and white, on the first sheet below the printable area
  private drawLegend(): void {
    const { doc, size } = this.c;
    const y = size.h - 3.2;
    doc.setFontSize(7);
    doc.setTextColor(0);
    doc.setDrawColor(0);
    doc.setLineWidth(0.25);
    let x = MARGIN_MM + LEGEND_R;
    this.markInProgress(x, y);
    x = this.legendLabel(msg.sheet.inProgress, x, y);
    this.markDone(x, y);
    x = this.legendLabel(msg.sheet.done, x, y);
    this.markNeedsEstimate(x, y);
    x = this.legendLabel(msg.sheet.needsEstimate, x, y);
    this.text.draw(msg.sheet.barLegend, x, y + 0.8, { face: 'regular' });
  }

  // the text beside a mark; -> where the next mark goes
  private legendLabel(text: string, x: number, y: number): number {
    this.text.draw(text, x + LEGEND_R + 1.5, y + 0.8, { face: 'regular' });
    // grouped: the step is rounded once, then added
    return x + (LEGEND_R + 1.5 + this.text.width(text, 'regular') + 6);
  }

  // a ring with a half disc
  private markInProgress(x: number, y: number): void {
    const { doc } = this.c;
    const r = LEGEND_R;
    doc.circle(x, y, r, 'S');
    const half = Array.from({ length: 13 }, (_, i) => -Math.PI / 2 + (i * Math.PI) / 12);
    const pts = half.map((a) => [x + r * 0.7 * Math.cos(a), y + r * 0.7 * Math.sin(a)] as const);
    doc.lines(pts.slice(1).map((q, i) => [q[0] - pts[i][0], q[1] - pts[i][1]]), pts[0][0], pts[0][1], [1, 1], 'F',
      true);
  }

  // a solid disc with a white tick
  private markDone(x: number, y: number): void {
    const { doc } = this.c;
    doc.circle(x, y, LEGEND_R, 'FD');
    doc.setDrawColor(255);
    doc.lines([[0.45, 0.45], [0.9, -0.9]], x - 0.65, y + 0.05, [1, 1], 'S');
    doc.setDrawColor(0);
  }

  // a ring with a question mark
  private markNeedsEstimate(x: number, y: number): void {
    const { doc } = this.c;
    doc.circle(x, y, LEGEND_R, 'S');
    doc.setFontSize(6);
    this.text.draw('?', x, y + 0.7, { face: 'regular', align: 'center' });
    doc.setFontSize(7);
  }

  // svg2pdf resolves fonts and styles for every <text> (about 1.5 ms each), so the shapes go through it
  // and the texts are placed with jsPDF directly, clipped to the printable area like the shapes are
  private drawTexts(texts: PrintText[], world: Rect): void {
    const { doc, pl } = this.c;
    if (!texts.length) {
      return;
    }
    const k = pl.mmPerPx;
    doc.saveGraphicsState();
    doc.rect(MARGIN_MM, MARGIN_MM, pl.printable.w, pl.printable.h, null);
    doc.clip();
    doc.discardPath();
    let lastSize = 0;
    let lastFill = '';
    for (const t of texts) {
      if (t.size !== lastSize) {
        doc.setFontSize(t.size * k * (72 / 25.4));
        lastSize = t.size;
      }
      if (t.fill !== lastFill) {
        doc.setTextColor(t.fill);
        lastFill = t.fill;
      }
      const x = MARGIN_MM + (t.x - world.x) * k;
      const y = MARGIN_MM + (t.y - world.y) * k;
      this.text.draw(t.str, x, y, { face: 'node', align: ALIGN[t.anchor] });
    }
    doc.restoreGraphicsState();
  }
}
