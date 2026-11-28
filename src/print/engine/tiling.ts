import { FIT, FIXED, LAND, PORT } from './words.js';
// Sheet tiling: how a chart of a given size is cut into sheets. Pure maths, no DOM.

export type Paper = 'A4' | 'A3' | 'Letter' | 'Tabloid';
export type Orientation = 'landscape' | 'portrait';
export type Scale = { mode: 'fit'; sheetsWide: number } | { mode: 'fixed'; percent: number };
export interface Bounds { width: number; height: number }
export interface Size { w: number; h: number }
export interface Tile { col: number; row: number; label: string; world: { x: number; y: number; w: number; h: number } }
export interface Plan {
  mmPerPx: number; cols: number; rows: number; count: number; tiles: Tile[]; printable: Size;
  minTextPt: number; tooSmall: boolean; label: string;
}
export interface PlanOptions {
  bounds: Bounds;
  paper?: Paper;
  orientation?: Orientation;
  scale: Scale;
  overlapMm?: number;
}

export const MM_PER_PX = 25.4 / 96; // CSS px -> mm at 100%
export const MARGIN_MM = 12;        // room on every sheet for the header, crop marks and neighbour labels
export const MIN_TEXT_PT = 6;       // smaller node text is not readable on paper
export const SMALLEST_TEXT_PX = 11.5; // the codes and totals are the smallest text on a node
export const MAX_SHEETS_WIDE = 10;
export const LARGE_SHEETS = 50;    // more sheets than this get a warning with the count before generating
export const MIN_PERCENT = 25;
export const MAX_PERCENT = 200;

// landscape sizes in mm (long edge = width)
export const PAPERS: Record<Paper, Size> = {
  A4: { w: 297, h: 210 },
  A3: { w: 420, h: 297 },
  Letter: { w: 279.4, h: 215.9 },
  Tabloid: { w: 431.8, h: 279.4 },
};

export function sheetSize(paper: Paper, orientation: Orientation): Size {
  const { w, h } = PAPERS[paper];
  return orientation === PORT ? { w: h, h: w } : { w, h };
}

export function printableSize(paper: Paper, orientation: Orientation): Size {
  const s = sheetSize(paper, orientation);
  return { w: s.w - 2 * MARGIN_MM, h: s.h - 2 * MARGIN_MM };
}

export const minTextPt = (mmPerPx: number): number => SMALLEST_TEXT_PX * mmPerPx * (72 / 25.4);

// "A", "B", … "Z", "AA"
export function rowLetter(row: number): string {
  let s = '';
  for (let n = row + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  }
  return s;
}

const EPS = 1e-9;
const count = (extent: number, printable: number, overlap: number): number =>
  (extent <= printable + EPS ? 1 : 1 + Math.ceil((extent - printable - EPS) / (printable - overlap)));

// millimetres on paper per chart pixel; fit fills the full width of N sheets, and a small chart is enlarged for it,
// up to the largest fixed scale
function mmPerPxFor(scale: Scale, width: number, printable: Size, overlapMm: number): number {
  if (scale.mode === FIT) {
    const n = Math.min(MAX_SHEETS_WIDE, Math.max(1, Math.round(scale.sheetsWide)));
    return Math.min((n * printable.w - (n - 1) * overlapMm) / width, (MAX_PERCENT / 100) * MM_PER_PX);
  }
  return (Math.min(MAX_PERCENT, Math.max(MIN_PERCENT, scale.percent)) / 100) * MM_PER_PX;
}

interface Grid { cols: number; rows: number; mmPerPx: number; printable: Size; overlapMm: number }

// the sheets in row-major order, each with the part of the chart it shows
function tilesOf({ cols, rows, mmPerPx, printable, overlapMm }: Grid): Tile[] {
  const tiles: Tile[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      tiles.push({
        col, row, label: `${rowLetter(row)}${col + 1}`,
        world: {
          x: (col * (printable.w - overlapMm)) / mmPerPx,
          y: (row * (printable.h - overlapMm)) / mmPerPx,
          w: printable.w / mmPerPx,
          h: printable.h / mmPerPx,
        },
      });
    }
  }
  return tiles;
}

// scale: { mode: 'fit', sheetsWide: 1..10 } | { mode: 'fixed', percent: 25..200 }
// -> { mmPerPx, cols, rows, count, tiles, printable, minTextPt, tooSmall, label }
//    tile = { col, row, label, world: { x, y, w, h } } in chart pixels, row-major
export function plan({ bounds, paper = 'A4', orientation = LAND, scale, overlapMm = 5 }: PlanOptions): Plan {
  const printable = printableSize(paper, orientation);
  const width = Math.max(bounds.width, 1);
  const height = Math.max(bounds.height, 1);
  const mmPerPx = mmPerPxFor(scale, width, printable, overlapMm);
  const cols = count(width * mmPerPx, printable.w, overlapMm);
  const rows = count(height * mmPerPx, printable.h, overlapMm);
  const tiles = tilesOf({ cols, rows, mmPerPx, printable, overlapMm });
  const pt = minTextPt(mmPerPx);
  return {
    mmPerPx, cols, rows, count: cols * rows, tiles, printable,
    minTextPt: pt,
    tooSmall: pt < MIN_TEXT_PT - EPS,
    label: `${cols * rows} sheet${cols * rows === 1 ? '' : 's'}, ${cols} × ${rows}`,
  };
}

// the narrowest "fit to N sheets wide" whose text stays readable, or null if even 10 is too small
export function suggestSheetsWide(opts: Omit<PlanOptions, 'scale'>): number | null {
  for (let n = 1; n <= MAX_SHEETS_WIDE; n++) {
    if (!plan({ ...opts, scale: { mode: FIT, sheetsWide: n } }).tooSmall) {
      return n;
    }
  }
  return null;
}

// default: fit to 1 sheet wide when that stays readable, else 100%
export function defaultScale(opts: Omit<PlanOptions, 'scale'>): Scale {
  return plan({ ...opts, scale: { mode: FIT, sheetsWide: 1 } }).tooSmall ? { mode: FIXED,
    percent: 100 } : { mode: FIT, sheetsWide: 1 };
}
