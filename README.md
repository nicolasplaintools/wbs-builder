# wbs-builder

Static, browser-only web app for building a Work Breakdown Structure (PMI/PMBOK terminology) as a graphical tree, with activities, effort roll-up, zoom/pan and multi-sheet vector PDF printing.

- Vanilla JavaScript modules, SVG rendering, client-side PDF (jsPDF + svg2pdf.js)
- No backend; project data never leaves the browser
- Hosted on Cloudflare Pages

Full specification: [docs/SPEC.md](docs/SPEC.md)

## Layout

```
src/model/    tree, commands, roll-up, numbering
src/layout/   layout engine
src/view/     svg renderer, toolbar, panels
src/io/       json, outline import, autosave
src/print/    sheet tiling, pdf export
tests/        unit tests for model, layout, io, tiling
```
