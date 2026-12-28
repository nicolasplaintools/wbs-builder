// Vector PDF export: the chart is cut into sheets and every sheet is the same SVG, clipped to its tile.
// Loaded on demand (jsPDF is large). Fonts are fetched from /fonts and embedded as TrueType.
import { jsPDF } from 'jspdf';
import { FONT, buildPrintModel, type ContentKind } from '../engine/drawing/svg.js';
import { plan, sheetSize, type Orientation, type Paper, type Scale, type Size } from '../engine/tiling.js';
import { progressOf } from '../../model/calc/progress.js';
import type { Tree, View } from '../../model/tree.js';
import { progressHeading } from '../../present/progress-format.js';
import { PLAN, PROG } from '../../model/vocab.js';
import { riskRows } from '../engine/risk-rows.js';
import { needsJapanese } from '../engine/meta/coverage.js';
import { RiskPages } from './risk-pages.js';
import { JAPANESE, SANS } from './pdf-text.js';
import { SheetPainter, type Clock, type SheetCtx } from './sheet-painter.js';
import { FULL, LAND, PORT } from '../engine/words.js';
import { lang, msg } from '../../i18n/index.js';

const FONT_FILES = [
  { family: FONT, style: 'normal', file: 'IBMPlexSansCondensed-Regular.ttf' },
  { family: SANS, style: 'normal', file: 'IBMPlexSans-Regular.ttf' },
  // jsPDF/svg2pdf must see the bold face registered by style alone, see docs/spike-pdf-fonts.md
  { family: SANS, style: 'bold', file: 'IBMPlexSans-SemiBold.ttf' },
];
// about 5.7 MB each, so fetched only for a project that has Japanese in it
const JAPANESE_FILES = [
  { family: JAPANESE, style: 'normal', file: 'IBMPlexSansJP-Regular.ttf' },
  { family: JAPANESE, style: 'bold', file: 'IBMPlexSansJP-SemiBold.ttf' },
];
const SCREEN_WEIGHTS = ['400', '600'];

type FontFile = (typeof FONT_FILES)[number];
interface LoadedFont extends FontFile { data: string }
const fontCache = new Map<string, Promise<LoadedFont>>();

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

async function fetchFont(base: string, f: FontFile): Promise<LoadedFont> {
  const res = await fetch(new URL(base + f.file, document.baseURI));
  if (!res.ok) {
    throw new Error(msg.print.fontFailed(f.file, res.status));
  }
  return { ...f, data: toBase64(await res.arrayBuffer()) };
}

// a fetch that failed is tried again next time
function loadFont(base: string, f: FontFile): Promise<LoadedFont> {
  const cached = fontCache.get(f.file) ?? fetchFont(base, f).catch((e: unknown) => {
    fontCache.delete(f.file);
    throw e;
  });
  fontCache.set(f.file, cached);
  return cached;
}

// the fonts to embed. Line breaks are measured with the screen's copy of the Japanese font, so that must be there too
async function loadFonts(base: string, japanese: boolean): Promise<LoadedFont[]> {
  if (japanese) {
    await Promise.all(SCREEN_WEIGHTS.map((w) => document.fonts.load(`${w} 13px "IBM Plex Sans JP"`, '日')));
  }
  return Promise.all([...FONT_FILES, ...(japanese ? JAPANESE_FILES : [])].map((f) => loadFont(base, f)));
}

// -> { blob, sheets, timings }
export interface ExportOptions {
  tree: Tree;
  rootId?: string;
  content?: ContentKind;
  view?: View;
  risks?: boolean; // risk badges on the nodes, and the risk table on pages after the chart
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

// the Progress figures of what is printed, under the sheet header; none on a Plan print
function headingOf(o: Resolved, view: View): SheetCtx['heading'] {
  const { tree, rootId } = o;
  return view === PROG
    ? progressHeading(progressOf(tree).get(rootId)!, tree.settings.displayUnit, tree.settings.hoursPerDay,
      rootId === tree.rootId ? msg.sheet.progress : msg.sheet.branchProgress) : undefined;
}

// the print model, the sheet plan and the empty document they are drawn into
function sheetContext(o: Resolved, fonts: LoadedFont[], clock: Clock): SheetCtx {
  const { tree, rootId, content, view, risks, measureText } = o;
  const t0 = performance.now();
  const model = buildPrintModel(tree, { rootId, content, view, risks, measureText });
  const heading = headingOf(o, model.view);
  const pl = plan({ bounds: model.bounds, paper: o.paper, orientation: o.orientation, scale: o.scale,
    overlapMm: o.overlapMm });
  const size = sheetSize(o.paper, o.orientation);
  const orientation = o.orientation === PORT ? 'p' : 'l';
  clock('model', t0);
  const doc = newDocument(size, orientation, msg.sheet.docTitle(o.title, !!heading), fonts);
  return { doc, model, pl, size, orientation, title: o.title, date: o.date, heading };
}

async function drawSheets(sheet: SheetCtx, o: Resolved, clock: Clock): Promise<void> {
  const { pl } = sheet;
  const painter = new SheetPainter(sheet, clock);
  for (let i = 0; i < pl.tiles.length; i++) {
    if (o.signal?.aborted) {
      throw new DOMException('Cancelled', 'AbortError');
    }
    await painter.drawSheet(i);
    o.onProgress?.(i + 1, pl.count);
    await new Promise<void>((r) => setTimeout(r)); // let the page repaint between sheets
  }
}

export async function exportPdf(opts: ExportOptions): Promise<{ blob: Blob; sheets: number; riskPages: number;
  timings: Record<string, number> }> {
  const o = withDefaults(opts);
  const t: Record<string, number> = { fonts: 0, model: 0, svg: 0, draw: 0, text: 0, output: 0 };
  const clock: Clock = (key, t0) => {
    t[key] += performance.now() - t0;
  };
  let t0 = performance.now();
  const japanese = lang === 'ja' || needsJapanese(o.title + JSON.stringify([o.tree.nodes, o.tree.risks, o.tree.team]));
  const fonts = await loadFonts(o.fontBase, japanese);
  clock('fonts', t0);
  const sheet = sheetContext(o, fonts, clock);
  await drawSheets(sheet, o, clock);
  const riskPages = o.risks ? new RiskPages(sheet).draw(riskRows(o.tree, o.rootId)) : 0;
  t0 = performance.now();
  const blob = sheet.doc.output('blob');
  clock('output', t0);
  return { blob, sheets: sheet.pl.count, riskPages, timings: t };
}
