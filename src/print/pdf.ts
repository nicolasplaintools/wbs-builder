// Vector PDF export: the chart is cut into sheets and every sheet is the same SVG, clipped to its tile.
// Loaded on demand (jsPDF is large). Fonts are fetched from /fonts and embedded as TrueType.
import { jsPDF } from 'jspdf';
import { svg2pdf } from 'svg2pdf.js';
import { FONT, buildPrintModel, tileSvg, tileTexts, type ContentKind, type PrintText, type Rect } from './svg.js';
import { MARGIN_MM, plan, rowLetter, sheetSize, type Orientation, type Paper, type Plan, type Scale, type Size,
  type Tile } from './tiling.js';
import type { Tree } from '../model/tree.js';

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
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function loadFonts(base: string): Promise<LoadedFont[]> {
  fontCache ??= Promise.all(FONT_FILES.map(async (f) => {
    const res = await fetch(new URL(base + f.file, document.baseURI));
    if (!res.ok) throw new Error(`Could not load the font ${f.file} (${res.status}).`);
    return { ...f, data: toBase64(await res.arrayBuffer()) };
  })).catch((e) => { fontCache = null; throw e; });
  return fontCache;
}

// header, crop marks at the corners of the printable area, and the labels of the neighbouring sheets
function drawFurniture(doc: jsPDF, t: Tile, pl: Plan, size: Size, meta: { title: string; date: string }): void {
  const M = MARGIN_MM;
  const { w: pw, h: ph } = pl.printable;
  doc.setTextColor(0);
  doc.setDrawColor(0);

  doc.setFont(SANS, 'bold');
  doc.setFontSize(9);
  const room = size.w - 2 * M - 62;
  let title = meta.title;
  while (title.length > 4 && doc.getTextWidth(title) > room) title = title.slice(0, -2);
  doc.text(title === meta.title ? title : title.trimEnd() + '…', M, 6.5);
  doc.setFont(SANS, 'normal');
  doc.setFontSize(8);
  doc.text(`Sheet ${t.label} · ${meta.date}`, size.w - M, 6.5, { align: 'right' });

  doc.setLineWidth(0.2);
  for (const [cx, cy] of [[M, M], [M + pw, M], [M, M + ph], [M + pw, M + ph]]) {
    const dx = cx === M ? -1 : 1;
    const dy = cy === M ? -1 : 1;
    doc.line(cx + dx, cy, cx + dx * 4, cy);
    doc.line(cx, cy + dy, cx, cy + dy * 4);
  }

  doc.setFontSize(7);
  const lab = (row: number, col: number) => `${rowLetter(row)}${col + 1}`;
  if (t.col > 0) doc.text(`< ${lab(t.row, t.col - 1)}`, M - 5, M + ph / 2, { align: 'right' });
  if (t.col < pl.cols - 1) doc.text(`${lab(t.row, t.col + 1)} >`, M + pw + 5, M + ph / 2);
  if (t.row > 0) doc.text(`^ ${lab(t.row - 1, t.col)}`, M + pw / 2, M - 2.5, { align: 'center' });
  if (t.row < pl.rows - 1) doc.text(`v ${lab(t.row + 1, t.col)}`, M + pw / 2, M + ph + 5.5, { align: 'center' });
}

// svg2pdf resolves fonts and styles for every <text> (about 1.5 ms each), so the shapes go through it
// and the texts are placed with jsPDF directly, clipped to the printable area like the shapes are
function drawTexts(doc: jsPDF, texts: PrintText[], world: Rect, pl: Plan): void {
  if (!texts.length) return;
  const k = pl.mmPerPx;
  doc.saveGraphicsState();
  doc.rect(MARGIN_MM, MARGIN_MM, pl.printable.w, pl.printable.h, null);
  doc.clip();
  doc.discardPath();
  doc.setFont(FONT, 'normal');
  let lastSize = 0;
  let lastFill = '';
  for (const t of texts) {
    if (t.size !== lastSize) { doc.setFontSize(t.size * k * (72 / 25.4)); lastSize = t.size; }
    if (t.fill !== lastFill) { doc.setTextColor(t.fill); lastFill = t.fill; }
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

export async function exportPdf({
  tree, rootId = tree.rootId, content = 'full', paper = 'A4', orientation = 'landscape', scale, overlapMm = 5,
  measureText, title, date, fontBase = 'fonts/', onProgress, signal,
}: ExportOptions): Promise<{ blob: Blob; sheets: number; timings: Record<string, number> }> {
  const t: Record<string, number> = { fonts: 0, model: 0, svg: 0, draw: 0, text: 0, output: 0 };
  const clock = (key: string, t0: number): void => { t[key] += performance.now() - t0; };
  let t0 = performance.now();
  const fonts = await loadFonts(fontBase);
  clock('fonts', t0);
  t0 = performance.now();
  const model = buildPrintModel(tree, { rootId, content, measureText });
  const pl = plan({ bounds: model.bounds, paper, orientation, scale, overlapMm });
  const size = sheetSize(paper, orientation);
  const o = orientation === 'portrait' ? 'p' : 'l';

  clock('model', t0);
  const doc = new jsPDF({ unit: 'mm', format: [size.w, size.h], orientation: o, compress: true });
  doc.setProperties({ title: `${title} (WBS)`, creator: 'WBS Builder' });
  for (const f of fonts) {
    doc.addFileToVFS(f.file, f.data);
    doc.addFont(f.file, f.family, f.style);
  }

  for (let i = 0; i < pl.tiles.length; i++) {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    const tile = pl.tiles[i];
    if (i > 0) doc.addPage([size.w, size.h], o);
    drawFurniture(doc, tile, pl, size, { title, date });
    t0 = performance.now();
    const svg = new DOMParser().parseFromString(tileSvg(model, tile.world, { texts: false }),
      'image/svg+xml').documentElement;
    clock('svg', t0);
    t0 = performance.now();
    await svg2pdf(svg, doc, { x: MARGIN_MM, y: MARGIN_MM, width: pl.printable.w, height: pl.printable.h });
    clock('draw', t0);
    t0 = performance.now();
    drawTexts(doc, tileTexts(model, tile.world), tile.world, pl);
    clock('text', t0);
    onProgress?.(i + 1, pl.count);
    await new Promise<void>((r) => setTimeout(r)); // let the page repaint between sheets
  }
  t0 = performance.now();
  const blob = doc.output('blob');
  clock('output', t0);
  return { blob, sheets: pl.count, timings: t };
}
