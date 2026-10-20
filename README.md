# wbs-builder

Static, browser-only web app for building a Work Breakdown Structure (PMI/PMBOK terminology) as a graphical tree, with activities, effort roll-up, zoom/pan and multi-sheet vector PDF printing.

- TypeScript (strict) modules bundled by esbuild, SVG rendering, client-side PDF (jsPDF + svg2pdf.js)
- No backend; project data never leaves the browser
- Hosted on Cloudflare Pages

Full specification: [docs/SPEC.md](docs/SPEC.md)

## Layout

```
src/model/    tree, commands, roll-up, numbering
src/*.ts      page wiring: main, file actions, other-tab guard, theme/menu shell
src/layout/   layout engine
src/view/     svg renderer, toolbar, panels
src/io/       json, outline import, autosave
src/print/    sheet tiling, pdf export
tests/        unit tests for model, layout, io, tiling
scripts/      build, browser tests (e2e, monkey), font and contrast tools
```

Imports keep the `.js` extension (`from './tree.js'`); TypeScript, esbuild and tsx all resolve them to the `.ts` file. `public/theme-init.js` stays plain JavaScript because the browser loads it as is.

## Develop

```
npm ci
npm run dev        # build + serve on http://localhost:8080, rebuilds on change
npm run typecheck  # tsc --noEmit over src, tests and scripts (esbuild strips types, it does not check them)
npm run lint       # typescript-eslint (type-aware): max 400 lines per file, 120 columns, one class per file
npm test           # unit tests (node:test through tsx)
npx tsx scripts/contrast.ts   # WCAG contrast of the theme tokens, both themes
npm run e2e        # browser cases in Chrome against dist/ (build first; CHROME_PATH if not /usr/bin/google-chrome)
npm run build      # static site in dist/ and wbs-builder.zip
```

### Monkey tests

- `tests/monkey.test.ts` runs 40 seeded random sessions of edits, moves, deletes, undo/redo, drops and navigation. After every step it checks the tree shape, roll-up, numbering, save/open round trip and (every few steps) that no boxes overlap. It is part of `npm test`; replay one failure with `MONKEY_SEED=17 npx tsx --test tests/monkey.test.ts`.
- `scripts/monkey-browser.ts` does the same in a real Chrome with random clicks, drags, keys and toolbar use against `dist/`: `npm run build && npm run monkey -- <seed> <steps> <sessions>`. It fails on any page error, overlapping nodes or a broken accessible tree, and checks the rough-estimate marks (only a planning package reads "rough", ancestors read "~" and agree with their labels, a rough package is never "incomplete").


## Deploy (Cloudflare Pages)

Connect the repository in Cloudflare Pages (Workers & Pages → Create → Pages → connect Bitbucket, or upload `dist/` directly) with:

| Setting | Value |
| --- | --- |
| Build command | `npm run build` |
| Build output directory | `dist` |

`npm run build` also writes `wbs-builder.zip` (the same site, without source maps) for Cloudflare's direct-upload option; files sit at the archive root.
| Node version | 22 (env `NODE_VERSION=22`) |

`public/_headers` sets a strict Content-Security-Policy (no external requests; everything is served from the same origin) and long-lived caching for fonts and hashed chunks. `bitbucket-pipelines.yml` runs the tests and build on every push. After connecting a custom domain, nothing else in the app needs to change.
