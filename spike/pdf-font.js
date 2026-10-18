// Spike: jsPDF + svg2pdf.js with embedded IBM Plex, rendering one WBS node from SVG.
import { jsPDF } from 'jspdf';
import { svg2pdf } from 'svg2pdf.js';
import regular from '../public/fonts/IBMPlexSansCondensed-Regular.ttf';
import semibold from '../public/fonts/IBMPlexSansCondensed-SemiBold.ttf';

const b64 = (d) => d.slice(d.indexOf(',') + 1);

async function run() {
  const svgText = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="70" viewBox="0 0 200 70">
    <rect x="1" y="1" width="180" height="56" fill="#fff" stroke="#24272B" stroke-width="2"/>
    <text x="10" y="22" font-family="PlexCond" font-weight="bold" font-size="13" fill="#24272B">Back end</text>
    <text x="10" y="42" font-family="PlexCond" font-size="11.5" fill="#5B6066">1.1.2 · 13.0 pd</text>
  </svg>`;
  const el = new DOMParser().parseFromString(svgText, 'image/svg+xml').documentElement;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
  doc.addFileToVFS('PlexCond-Regular.ttf', b64(regular));
  doc.addFont('PlexCond-Regular.ttf', 'PlexCond', 'normal');
  doc.addFileToVFS('PlexCond-SemiBold.ttf', b64(semibold));
  doc.addFont('PlexCond-SemiBold.ttf', 'PlexCond', 'bold');
  await svg2pdf(el, doc, { x: 20, y: 20, width: 100, height: 35 });
  return doc.output('datauristring');
}

run().then(
  (e) => { document.body.innerHTML = '<pre id="out">ERR ' + (e && e.stack || e) + '</pre>'; },
);
