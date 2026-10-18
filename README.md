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

## Develop

```
npm ci
npm run dev        # build + serve on http://localhost:8080, rebuilds on change
npm test           # unit tests (node --test)
node scripts/contrast.js   # WCAG contrast of the theme tokens, both themes
npm run build      # static site in dist/
```

## Deploy (Cloudflare Pages)

Connect the repository in Cloudflare Pages (Workers & Pages → Create → Pages → connect Bitbucket, or upload `dist/` directly) with:

| Setting | Value |
| --- | --- |
| Build command | `npm run build` |
| Build output directory | `dist` |

`npm run build` also writes `wbs-builder.zip` (the same site, without source maps) for Cloudflare's direct-upload option; files sit at the archive root.
| Node version | 22 (env `NODE_VERSION=22`) |

`public/_headers` sets a strict Content-Security-Policy (no external requests; everything is served from the same origin) and long-lived caching for fonts and hashed chunks. `bitbucket-pipelines.yml` runs the tests and build on every push. After connecting a custom domain, nothing else in the app needs to change.
