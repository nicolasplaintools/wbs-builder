// Text in the PDF. jsPDF draws a string with one font and has no fallback, so a text is drawn run by run: the Latin
// face where it has the characters, the Japanese one where only that has them. Size and colour are the caller's.
import type { jsPDF } from 'jspdf';
import { FONT } from '../engine/drawing/svg.js';
import { fontRuns, type Ranges, type Run } from '../engine/meta/coverage.js';
import { GLYPHS } from '../engine/meta/glyphs.js';

export const SANS = 'PlexSans';
export const JAPANESE = 'PlexJP';

export type Face = 'node' | 'regular' | 'bold';
export type Align = 'left' | 'center' | 'right';
interface Style { face: Face; align?: Align }

const FACES: Record<Face, { family: string; style: string; glyphs: Ranges }> = {
  node: { family: FONT, style: 'normal', glyphs: GLYPHS.node },
  regular: { family: SANS, style: 'normal', glyphs: GLYPHS.title },
  bold: { family: SANS, style: 'bold', glyphs: GLYPHS.title },
};
const SHIFT: Record<Align, number> = { left: 0, center: 0.5, right: 1 }; // share of the width left of x

export class PdfText {
  constructor(private readonly doc: jsPDF) {}

  width(text: string, face: Face): number {
    return this.runs(text, face).reduce((sum, run) => sum + this.runWidth(run, face), 0);
  }

  // the text, or as much of it as `room` holds, ending in an ellipsis
  cut(text: string, room: number, face: Face): string {
    const chars = Array.from(text);
    if (this.width(text, face) <= room) {
      return text;
    }
    while (chars.length > 4 && this.width(chars.join(''), face) > room) {
      chars.pop();
    }
    return chars.join('').trimEnd() + '…';
  }

  draw(text: string, x: number, y: number, { face, align = 'left' }: Style): void {
    const runs = this.runs(text, face);
    let at = x - (align === 'left' ? 0 : SHIFT[align] * this.width(text, face));
    for (const run of runs) {
      this.use(run, face);
      this.doc.text(run.text, at, y);
      at += runs.length > 1 ? this.doc.getTextWidth(run.text) : 0;
    }
  }

  private runs(text: string, face: Face): Run[] {
    return fontRuns(text, FACES[face].glyphs);
  }

  private use(run: Run, face: Face): void {
    const { family, style } = FACES[face];
    this.doc.setFont(run.japanese ? JAPANESE : family, style);
  }

  private runWidth(run: Run, face: Face): number {
    this.use(run, face);
    return this.doc.getTextWidth(run.text);
  }
}
