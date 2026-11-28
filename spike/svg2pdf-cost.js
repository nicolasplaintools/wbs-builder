// Spike: where does svg2pdf spend its time? per call, or per node?
import { jsPDF } from 'jspdf';
import { svg2pdf } from 'svg2pdf.js';
import { demoTree } from '../src/files/samples/demo.js';
import { buildPrintModel, tileSvg } from '../src/print/engine/drawing/svg.js';
import regular from '../public/fonts/IBMPlexSansCondensed-Regular.ttf';

const b64 = (d) => d.slice(d.indexOf(',') + 1);
const parse = (src) => new DOMParser().parseFromString(src, 'image/svg+xml').documentElement;

async function run() {
  const out = [];
  const model = buildPrintModel(demoTree(500));
  const doc = new jsPDF({ unit: 'mm', format: [297, 210], orientation: 'l', compress: true });
  doc.addFileToVFS('c.ttf', b64(regular));
  doc.addFont('c.ttf', 'PlexCond', 'normal');
  const time = async (label, fn) => { const t = performance.now(); await fn(); out.push(`${label}: ${(performance.now() - t).toFixed(0)} ms`); };
  const W = model.bounds.width, H = model.bounds.height;
  const n = (src) => (src.match(/<text/g) || []).length;

  const empty = tileSvg(model, { x: 99999, y: 99999, w: 300, h: 200 });
  await time('empty svg (call overhead)', () => svg2pdf(parse(empty), doc, { x: 12, y: 12, width: 273, height: 186 }));
  await time('empty svg again', () => svg2pdf(parse(empty), doc, { x: 12, y: 12, width: 273, height: 186 }));
  const tile = tileSvg(model, { x: 0, y: 0, w: 1032, h: 703 });
  await time(`one tile (${n(tile)} texts)`, () => svg2pdf(parse(tile), doc, { x: 12, y: 12, width: 273, height: 186 }));
  const full = tileSvg(model, { x: 0, y: 0, w: W, h: H });
  await time(`whole chart once (${n(full)} texts, ${W.toFixed(0)}x${H.toFixed(0)} px)`, () => svg2pdf(parse(full), doc, { x: 12, y: 12, width: 273 * 12, height: 186 * 2 }));
  return out.join('\n');
}
run().then((t) => { document.body.innerHTML = '<pre id="out">' + t + '</pre>'; }, (e) => { document.body.innerHTML = '<pre id="out">ERR ' + (e.stack || e) + '</pre>'; });
