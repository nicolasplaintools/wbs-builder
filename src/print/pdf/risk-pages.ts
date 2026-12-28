// The risk table: extra pages at the end of the PDF, same paper and orientation as the chart sheets. One row per risk
// with its score and level in words (the PDF is black and white), wrapped text, and the header row repeated on every
// page. Closed and mitigated risks are printed in gray.
import { OPEN } from '../../model/vocab.js';
import { wrapText } from '../../present/text.js';
import type { PrintRisk } from '../engine/risk-rows.js';
import { MARGIN_MM } from '../engine/tiling.js';
import { PdfText } from './pdf-text.js';
import type { SheetCtx } from './sheet-painter.js';
import { msg } from '../../i18n/index.js';

type Page = Pick<SheetCtx, 'doc' | 'size' | 'orientation' | 'title' | 'date'>;

const FONT_PT = 8;
const LINE_MM = 3.6;
const PAD_MM = 1.2;
const TITLE_Y = MARGIN_MM + 4;
const TABLE_Y = MARGIN_MM + 8;
const GRAY = 90;
const SCORE_W = 12;
const RATING_W = 14;
const STATUS_W = 18;

interface Column { head: string; w: number; text: (r: PrintRisk) => string }

// the score and its level over two lines, then the columns that share what is left of the width
function columns(width: number): Column[] {
  const rest = width - SCORE_W - RATING_W - STATUS_W;
  return [
    { head: msg.sheet.score, w: SCORE_W, text: (r) => `${r.score}\n${msg.common.riskLevel[r.level]}` },
    { head: msg.sheet.rating, w: RATING_W, text: (r) => `${r.probability} × ${r.impact}` },
    { head: msg.sheet.risk, w: rest * 0.3, text: (r) => r.title },
    { head: msg.sheet.node, w: rest * 0.26, text: (r) => r.node },
    { head: msg.sheet.status, w: STATUS_W, text: (r) => msg.common.riskStatus[r.status] },
    { head: msg.sheet.owner, w: rest * 0.14, text: (r) => r.owner },
    { head: msg.sheet.response, w: rest * 0.3, text: (r) => r.response },
  ];
}

export class RiskPages {
  private readonly cols: Column[];
  private y = TABLE_Y;
  private pages = 0;
  private readonly text: PdfText;

  constructor(private readonly c: Page) {
    this.text = new PdfText(c.doc);
    this.cols = columns(c.size.w - 2 * MARGIN_MM);
  }

  // -> how many pages were added
  draw(rows: PrintRisk[]): number {
    if (!rows.length) {
      return 0;
    }
    this.newPage();
    for (const r of rows) {
      this.drawRow(r);
    }
    return this.pages;
  }

  private newPage(): void {
    const { doc, size, orientation } = this.c;
    doc.addPage([size.w, size.h], orientation);
    this.pages++;
    this.drawHeader();
    this.drawColumnHeads();
  }

  private drawHeader(): void {
    const { doc, size, title, date } = this.c;
    doc.setTextColor(0);
    doc.setFontSize(9);
    this.text.draw(this.text.cut(title, size.w - 2 * MARGIN_MM - 40, 'bold'), MARGIN_MM, 6.5, { face: 'bold' });
    doc.setFontSize(8);
    this.text.draw(msg.sheet.riskDate(date), size.w - MARGIN_MM, 6.5, { face: 'regular', align: 'right' });
    doc.setFontSize(11);
    this.text.draw(this.pages > 1 ? msg.sheet.registerMore : msg.sheet.register, MARGIN_MM, TITLE_Y,
      { face: 'bold' });
  }

  private drawColumnHeads(): void {
    const { doc, size } = this.c;
    doc.setFontSize(FONT_PT);
    let x = MARGIN_MM;
    for (const col of this.cols) {
      this.text.draw(col.head, x + PAD_MM, TABLE_Y + LINE_MM, { face: 'bold' });
      x += col.w;
    }
    this.y = TABLE_Y + LINE_MM + PAD_MM * 2;
    doc.setLineWidth(0.3);
    doc.line(MARGIN_MM, this.y - PAD_MM, size.w - MARGIN_MM, this.y - PAD_MM);
  }

  // the lines of each cell, wrapped to its column
  private cells(r: PrintRisk): string[][] {
    this.c.doc.setFontSize(FONT_PT);
    const measure = (s: string): number => this.text.width(s, 'regular');
    return this.cols.map((col) => col.text(r).split('\n')
      .flatMap((line) => wrapText(line, col.w - 2 * PAD_MM, measure)));
  }

  private drawRow(r: PrintRisk): void {
    const { doc, size } = this.c;
    const cells = this.cells(r);
    const height = Math.max(...cells.map((l) => l.length)) * LINE_MM + 2 * PAD_MM;
    if (this.y + height > size.h - MARGIN_MM) {
      this.newPage();
    }
    doc.setFontSize(FONT_PT);
    doc.setTextColor(r.status === OPEN ? 0 : GRAY);
    let x = MARGIN_MM;
    cells.forEach((lines, i) => {
      lines.forEach((line, n) => {
        this.text.draw(line, x + PAD_MM, this.y + LINE_MM - 0.8 + n * LINE_MM, { face: 'regular' });
      });
      x += this.cols[i].w;
    });
    this.y += height;
    doc.setDrawColor(200);
    doc.setLineWidth(0.1);
    doc.line(MARGIN_MM, this.y - PAD_MM, size.w - MARGIN_MM, this.y - PAD_MM);
    doc.setDrawColor(0);
  }
}
