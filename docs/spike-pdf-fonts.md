# Spike: PDF with embedded IBM Plex (jsPDF 4.2.1 + svg2pdf.js 2.8.1)

Result: works. `spike/pdf-font.js` renders one WBS node from SVG into a PDF with both Plex Sans Condensed
weights embedded, selectable text, and no clipping. Verified in headless Chrome, `pdffonts` and a Ghostscript render.

Findings the print module must respect:

1. **TTF needed.** The `@ibm/plex-*` npm packages ship only WOFF/WOFF2; jsPDF embeds TTF only.
   `scripts/woff-to-ttf.js` unwraps WOFF 1.0 into TTF (lossless) into `public/fonts/`.
2. **Register weights as style only.** `doc.addFont(file, 'PlexCond', 'bold')` — do not pass a weight argument:
   jsPDF concatenates style + weight (`"boldbold"`) and svg2pdf then fails to find the face and falls back to Times.
3. **Use `font-weight="bold"` (or 700) in SVG text for PDF.** svg2pdf only maps `bold`/700 to the bold face, so the
   semibold (600) screen weight must be rendered as `bold` in the print SVG.
4. **The SVG needs a `viewBox`**, otherwise the output is clipped to the width/height attributes.
5. Fonts are not subset (about 200 KB per face per PDF); acceptable for v1.
6. Poppler prints `Unknown character collection 'Adobe-Identity-H'` while rendering; harmless (missing CJK data).
