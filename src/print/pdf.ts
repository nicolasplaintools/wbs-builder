// Vector PDF export: the chart is cut into sheets and every sheet is the same SVG, clipped to its tile.
// Loaded on demand (jsPDF is large). Fonts are fetched from /fonts and embedded as TrueType.
import { jsPDF } from 'jspdf';
import { svg2pdf } from 'svg2pdf.js';
import { FONT, buildPrintModel, tileSvg, tileTexts, type ContentKind, type PrintModel, type PrintText,
  type Rect } from './svg.js';
import { MARGIN_MM, plan, rowLetter, sheetSize, type Orientation, type Paper, type Plan, type Scale, type Size,
  type Tile } from './tiling.js';
import { progressOf } from '../model/progress.js';
import type { Tree, View } from '../model/tree.js';
import { progressHeading } from '../view/progress-format.js';
import { PLAN, PROG } from '../model/vocab.js';
import { FULL, LAND, PORT } from './words.js';

const SANS = 'PlexSans';
const FONT_FILES = [
  { family: FONT, style: 'normal', file: 'IBMPlexSansCondensed-Regular.ttf' },
  { family: SANS, style: 'normal', file: 'IBMPlexSans-Regular.ttf' },
  // jsPDF/svg2pdf must see the bold face registered by style alone, see docs/spike-pdf-fonts.md
  { family: SANS, style: 'bold', file: 'IBMPlexSans-SemiBold.ttf' },
];

interface LoadedFont { family: string; style: string; file: string; data: string }
let fontCache: Promise<LoadedFont[]> | null = null;

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

function loadFonts(base: string): Promise<LoadedFont[]> {
  fontCache ??= Promise.all(FONT_FILES.map(async (f) => {
    const res = await fetch(new URL(base + f.file, document.baseURI));
    if (!res.ok) {
      throw new Error(`Could not load the font ${f.file} (${res.status}).`);
    }
    return { ...f, data: toBase64(await res.arrayBuffer()) };
  })).catch((e) => {
    fontCache = null; throw e;
  });
  return fontCache;
}

interface SheetCtx {
  doc: jsPDF; model: PrintModel; pl: Plan; size: Size; orientation: 'p' | 'l'; title: string; date: string;
  heading: ReturnType<typeof progressHeading> | undefined;
}

function drawHeader(c: SheetCtx, t: Tile): void {
  const { doc, size } = c;
  const M = MARGIN_MM;
  doc.setFont(SANS, 'bold');
  doc.setFontSize(9);
  const room = size.w - 2 * M - 62;
  let title = c.title;
  while (title.length > 4 && doc.getTextWidth(title) > room) {
    title = title.slice(0, -2);
  }
  doc.text(title === c.title ? title : title.trimEnd() + '…', M, 6.5);
  doc.setFont(SANS, 'normal');
  doc.setFontSize(8);
  doc.text(`Sheet ${t.label} · ${c.date}`, size.w - M, 6.5, { align: 'right' });
  if (c.heading) {
    doc.text(c.heading, M + 3, 10.4);
  } // clear of the crop mark at the corner
}

function drawCropMarks(doc: jsPDF, pl: Plan): void {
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
function drawNeighbours(doc: jsPDF, t: Tile, pl: Plan): void {
  const M = MARGIN_MM;
  const { w: pw, h: ph } = pl.printable;
  doc.setFontSize(7);
  const lab = (row: number, col: number) => `${rowLetter(row)}${col + 1}`;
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

// header, crop marks at the corners of the printable area, and the labels of the neighbouring sheets
function drawFurniture(c: SheetCtx, t: Tile): void {
  c.doc.setTextColor(0);
  c.doc.setDrawColor(0);
  drawHeader(c, t);
  drawCropMarks(c.doc, c.pl);
  drawNeighbours(c.doc, t, c.pl);
}

// the status marks of the Progress view, in black and white, on the first sheet below the printable area
function drawLegend(doc: jsPDF, size: Size): void {
  const r = 1.3;
  let x = MARGIN_MM + r;
  const y = size.h - 3.2;
  doc.setFont(SANS, 'normal');
  doc.setFontSize(7);
  doc.setTextColor(0);
  doc.setDrawColor(0);
  doc.setLineWidth(0.25);
  const label = (text: string) => {
    doc.text(text, x + r + 1.5, y + 0.8); x += r + 1.5 + doc.getTextWidth(text) + 6;
  };
  doc.circle(x, y, r, 'S'); // in progress: a half disc
  const half = Array.from({ length: 13 }, (_, i) => -Math.PI / 2 + (i * Math.PI) / 12);
  const pts = half.map((a) => [x + r * 0.7 * Math.cos(a), y + r * 0.7 * Math.sin(a)] as const);
  doc.lines(pts.slice(1).map((q, i) => [q[0] - pts[i][0], q[1] - pts[i][1]]), pts[0][0], pts[0][1], [1, 1], 'F', true);
  label('in progress');
  doc.circle(x, y, r, 'FD'); // done: a solid disc with a white tick
  doc.setDrawColor(255);
  doc.lines([[0.45, 0.45], [0.9, -0.9]], x - 0.65, y + 0.05, [1, 1], 'S');
  doc.setDrawColor(0);
  label('done');
  doc.circle(x, y, r, 'S'); // needs an estimate: a ring with a question mark
  doc.setFontSize(6);
  doc.text('?', x, y + 0.7, { align: 'center' });
  doc.setFontSize(7);
  label('needs a remaining estimate');
  doc.text('bar: share complete (actual ÷ forecast)', x, y + 0.8);
}

// svg2pdf resolves fonts and styles for every <text> (about 1.5 ms each), so the shapes go through it
// and the texts are placed with jsPDF directly, clipped to the printable area like the shapes are
function drawTexts(doc: jsPDF, texts: PrintText[], world: Rect, pl: Plan): void {
  if (!texts.length) {
    return;
  }
  const k = pl.mmPerPx;
  doc.saveGraphicsState();
  doc.rect(MARGIN_MM, MARGIN_MM, pl.printable.w, pl.printable.h, null);
  doc.clip();
  doc.discardPath();
  doc.setFont(FONT, 'normal');
  let lastSize = 0;
  let lastFill = '';
  for (const t of texts) {
    if (t.size !== lastSize) {
      doc.setFontSize(t.size * k * (72 / 25.4)); lastSize = t.size;
    }
    if (t.fill !== lastFill) {
      doc.setTextColor(t.fill); lastFill = t.fill;
    }
    const x = MARGIN_MM + (t.x - world.x) * k;
    const y = MARGIN_MM + (t.y - world.y) * k;
    doc.text(t.str, x, y, t.anchor === 'start' ? undefined : { align: t.anchor === 'end' ? 'right' : 'center' });
  }
  doc.restoreGraphicsState();
}

// -> { blob, sheets, timings }
export interface ExportOptions {
  tree: Tree;
  rootId?: string;
  content?: ContentKind;
  view?: View;
  paper?: Paper;
  orientation?: Orientation;
  scale: Scale;
  overlapMm?: number;
  measureText?: ((s: string) => number) | undefined;
  title: string;
  date: string;
  fontBase?: string;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

// one sheet: furniture, the shapes through svg2pdf, then the texts
async function drawSheet(c: SheetCtx, i: number, clock: (key: string, t0: number) => void): Promise<void> {
  const { doc, model, pl, size } = c;
  const tile = pl.tiles[i];
  if (i > 0) {
    doc.addPage([size.w, size.h], c.orientation);
  }
  drawFurniture(c, tile);
  if (c.heading && i === 0) {
    drawLegend(doc, size);
  }
  let t0 = performance.now();
  const svg = new DOMParser().parseFromString(tileSvg(model, tile.world, { texts: false }),
    'image/svg+xml').documentElement;
  clock('svg', t0);
  t0 = performance.now();
  await svg2pdf(svg, doc, { x: MARGIN_MM, y: MARGIN_MM, width: pl.printable.w, height: pl.printable.h });
  clock('draw', t0);
  t0 = performance.now();
  drawTexts(doc, tileTexts(model, tile.world), tile.world, pl);
  clock('text', t0);
}

function newDocument(size: Size, orientation: 'p' | 'l', docTitle: string, fonts: LoadedFont[]): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: [size.w, size.h], orientation, compress: true });
  doc.setProperties({ title: docTitle, creator: 'WBS Builder' });
  for (const f of fonts) {
    doc.addFileToVFS(f.file, f.data);
    doc.addFont(f.file, f.family, f.style);
  }
  return doc;
}

const EXPORT_DEFAULTS: Required<Pick<ExportOptions, 'content' | 'view' | 'paper' | 'orientation' | 'overlapMm'
| 'fontBase'>> = { content: FULL, view: PLAN, paper: 'A4', orientation: LAND, overlapMm: 5,
  fontBase: 'fonts/' };

const withDefaults = (o: ExportOptions) => ({ ...EXPORT_DEFAULTS, ...o, rootId: o.rootId ?? o.tree.rootId });
type Resolved = ReturnType<typeof withDefaults>;
type Clock = (key: string, t0: number) => void;

// the print model, the sheet plan and the empty document they are drawn into
function sheetContext(o: Resolved, fonts: LoadedFont[], clock: Clock): SheetCtx {
  const { tree, rootId, content, view, measureText } = o;
  const t0 = performance.now();
  const model = buildPrintModel(tree, { rootId, content, view, measureText });
  const heading = model.view === PROG
    ? progressHeading(progressOf(tree).get(rootId)!, tree.settings.displayUnit, tree.settings.hoursPerDay,
      rootId === tree.rootId ? 'Progress' : 'Progress of this branch') : undefined;
  const pl = plan({ bounds: model.bounds, paper: o.paper, orientation: o.orientation, scale: o.scale,
    overlapMm: o.overlapMm });
  const size = sheetSize(o.paper, o.orientation);
  const orientation = o.orientation === PORT ? 'p' : 'l';
  clock('model', t0);
  const doc = newDocument(size, orientation, `${o.title} (${heading ? 'WBS progress' : 'WBS'})`, fonts);
  return { doc, model, pl, size, orientation, title: o.title, date: o.date, heading };
}

async function drawSheets(sheet: SheetCtx, o: Resolved, clock: Clock): Promise<void> {
  const { pl } = sheet;
  for (let i = 0; i < pl.tiles.length; i++) {
    if (o.signal?.aborted) {
      throw new DOMException('Cancelled', 'AbortError');
    }
    await drawSheet(sheet, i, clock);
    o.onProgress?.(i + 1, pl.count);
    await new Promise<void>((r) => setTimeout(r)); // let the page repaint between sheets
  }
}

export async function exportPdf(opts: ExportOptions): Promise<{ blob: Blob; sheets: number;
  timings: Record<string, number> }> {
  const o = withDefaults(opts);
  const t: Record<string, number> = { fonts: 0, model: 0, svg: 0, draw: 0, text: 0, output: 0 };
  const clock: Clock = (key, t0) => {
    t[key] += performance.now() - t0;
  };
  let t0 = performance.now();
  const fonts = await loadFonts(o.fontBase);
  clock('fonts', t0);
  const sheet = sheetContext(o, fonts, clock);
  await drawSheets(sheet, o, clock);
  t0 = performance.now();
  const blob = sheet.doc.output('blob');
  clock('output', t0);
  return { blob, sheets: sheet.pl.count, timings: t };
}
