# Spike: PDF with embedded IBM Plex (jsPDF 4.2.1 + svg2pdf.js 2.8.1)

Result: works. `spike/pdf-font.js` renders one WBS node from SVG into a PDF with both Plex Sans Condensed
weights embedded, selectable text, and no clipping. Verified in headless Chrome, `pdffonts` and a Ghostscript render.

Findings the print module must respect:

1. **TTF needed.** The `@ibm/plex-*` npm packages ship only WOFF/WOFF2; jsPDF embeds TTF only.
   `public/fonts/` holds IBM's own TTF files, unmodified, from the IBM/plex releases `@ibm/plex-sans@1.1.0` and
   `@ibm/plex-sans-condensed@2.0.0` (the same versions as the npm packages; asset `ibm-plex-sans*.zip`, folder
   `fonts/complete/ttf`). The glyph tables are identical to the ones an earlier WOFF-to-TTF unwrap gave.
2. **Register weights as style only.** `doc.addFont(file, 'PlexCond', 'bold')` — do not pass a weight argument:
   jsPDF concatenates style + weight (`"boldbold"`) and svg2pdf then fails to find the face and falls back to Times.
3. **Use `font-weight="bold"` (or 700) in SVG text for PDF.** svg2pdf only maps `bold`/700 to the bold face, so the
   semibold (600) screen weight must be rendered as `bold` in the print SVG.
4. **The SVG needs a `viewBox`**, otherwise the output is clipped to the width/height attributes.
5. An earlier note here said fonts are not subset. They are: a PDF is much smaller than the faces it embeds (a 200 KB
   face gave a 14 KB test PDF, a 5.7 MB Japanese one 283 KB).
6. Poppler prints `Unknown character collection 'Adobe-Identity-H'` while rendering; harmless (missing CJK data).

## Print performance (Phase 6)

svg2pdf costs about 1.5 ms per `<text>` element (font and style resolution) and almost nothing per call, so a
24-sheet chart of 500 nodes took 2.7-3.4 s to draw. The PDF module now sends only the shapes through svg2pdf and places
the texts with jsPDF directly (same positions, from the same model, clipped to the printable area): drawing fell to
0.3-0.6 s and the whole export to about 1.2 s, with a visually identical result.
