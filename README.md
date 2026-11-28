# wbs-builder

Static, browser-only web app for building a Work Breakdown Structure (PMI/PMBOK terminology) as a graphical tree, with activities, effort roll-up, zoom/pan and multi-sheet vector PDF printing.

- TypeScript (strict) modules bundled by esbuild, SVG rendering, client-side PDF (jsPDF + svg2pdf.js)
- No backend; project data never leaves the browser
- Hosted on Cloudflare Pages

Full specification: [docs/SPEC.md](docs/SPEC.md)

## Layout

```
src/model/     tree, numbering, levels; edit-commands/ (commands, undo), calc/ (effort, roll-up, progress)
src/present/   text formatting and wrapping shared by screen and PDF
src/layout/    layout engine
src/files/     formats/ (json, outline), storage/ (autosave), samples/
src/chart/     svg chart, zoom/pan; render/ (drawing), input/ (pointer, keys, drag and drop)
src/panels/    edit popover, settings panel
src/ui/        DOM helpers, message bar
src/print/     engine/ (tiling; drawing/, meta/), pdf/ (export), dialog/ (print panel)
src/app/       page wiring: state, file actions, keyboard, toolbar, other-tab guard
tests/         unit tests
scripts/       build, browser tests (e2e, monkey), font and contrast tools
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
- `scripts/monkey-browser.ts` does the same in a real Chrome with random clicks, drags, keys and toolbar use against `dist/`: `npm run build && npm run monkey -- <seed> <steps> <sessions>`. It fails on any page error, overlapping nodes or a broken accessible tree, and checks the rough-estimate marks (only a planning package reads "rough", ancestors read "~" and agree with their labels, a rough package is never "incomplete"). The seed fixes the choices but not the browser's timing, so a failed session may not replay: its steps and a Playwright trace are saved in `monkey-results/` (`npx playwright-core show-trace monkey-results/seed-<seed>.zip`).


## Deploy (Cloudflare Pages) and URL

The app is served at **`https://nicolasplaintools.com/wbs-builder/`**. The main site (repo `nicolasplaintools`, the "hub")
owns the domain and forwards every request under `/wbs-builder/` to this project's Pages deployment with the path
unchanged, so the build puts the whole app under that path:

```
dist/wbs-builder/   index.html, styles.css, app.js, chunks/, fonts/, theme-init.js
dist/_headers       security headers and caching (must sit at the root of the Pages output)
dist/_redirects     "/" -> "/wbs-builder/" for direct visits to the *.pages.dev address
```

Asset URLs in `index.html`, the code and the font loader are relative, so nothing else depends on the prefix; `npm run e2e`
checks that every request stays under `/wbs-builder/`. This project needs no custom domain of its own: add the domain to the hub's Pages project.

Connect the repository in Cloudflare Pages (Workers & Pages → Create → Pages → connect Bitbucket, or upload `wbs-builder.zip` directly) with:

| Setting | Value |
| --- | --- |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Node version | 22 (env `NODE_VERSION=22`) |

`npm run build` also writes `wbs-builder.zip` (the same output, without source maps) for the direct-upload option; files sit at the archive root. Then set this project's `*.pages.dev` address as `WBS_UPSTREAM` when building the hub.

`edge/_headers` sets a strict Content-Security-Policy (no external requests; everything is served from the same origin), `nosniff`, and long-lived caching for fonts and hashed chunks. The hub passes these headers through. `bitbucket-pipelines.yml` runs the tests and build on every push.

Storage on the shared origin: the app keeps its autosave in IndexedDB `wbs-builder` and `localStorage` `wbs-builder-pending`, and the theme in `localStorage` `npt-theme` (`seiji` = light, `kon` = dark), which every tool on nicolasplaintools.com shares; the old `theme` key (`light`/`dark`) is still read. Projects autosaved on an earlier `*.pages.dev` address stay there (browsers keep storage per origin); use Save to a file to move them.
