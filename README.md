# wbs-builder

Static, browser-only web app for building a Work Breakdown Structure (PMI/PMBOK terminology) as a graphical tree, with activities, effort roll-up, zoom/pan and multi-sheet vector PDF printing.

- TypeScript (strict) modules bundled by esbuild, SVG rendering, client-side PDF (jsPDF + svg2pdf.js)
- No backend; project data never leaves the browser
- Hosted on Cloudflare Pages

Full specification: [docs/SPEC.md](docs/SPEC.md)

Licence: [MIT](LICENSE). The fonts (IBM Plex) and the bundled libraries keep their own licences; their texts are in `public/THIRD-PARTY-NOTICES.txt`, which the build serves next to the app. After a dependency changes, run `npm run build && npm run notices && npm run build`.

## AI-ready: generate a WBS with any AI tool

The toolbar has two buttons that copy text for an AI tool (the confirmation in the message bar goes away after a few seconds):

- **AI prompt** copies a prompt fragment: it tells the AI to answer with the JSON only, describes the file format and its structural rules, gives a worked example and embeds the JSON Schema. Paste it into any chat or agent, add what the project is about, and open the JSON it returns with **Open** (or drop the file on the chart).
- **Schema** copies the JSON Schema (draft 2020-12) alone, for tools that accept a schema for structured output or for validating the answer.

The schema cannot express every rule (a package holds only packages or only activities, the root holds no activities, every node is reachable from the root once, only a childless package has a rough estimate); the prompt states them and the app enforces them when it opens the file, with a readable message. Both texts are built from the model's own constants in `src/files/ai/`, so they follow the format. Tests check the example and saved files against the schema (Ajv, a dev dependency only).

## Risk register

Each node can carry risks. A risk has a title, a **probability** and an **impact** (whole numbers from 1 to 5), a status (`open`, `mitigated` or `closed`), and an optional response and owner (a [team](#team) member). The **score** is probability × impact (1 to 25) and is never stored; up to 6 is low, up to 12 medium, above that high.

- **Risks panel** (warning-triangle button): lists the register, sortable by score, node or status. **Add risk** attaches a risk to the selected node; while the form is open, clicking another node moves the risk there. The pencil edits a risk, the trash deletes it after a confirmation popup, and a click on a row selects its node. Every change is an undo step, and deleting a node takes its risks along (undo brings them back).
- **Badge on the chart**: a node with open risks shows the highest open score of its branch on its top-right corner, in a faint gray, yellow or red by level; the number and the accessible label carry the level too. Clicking the badge opens the panel.
- **PDF**: with **Include risks** on in the print dialog (offered when what is printed has risks), each such node gets a black and white badge (white, gray or black disc by level, score inside), and extra pages after the chart list the risks: score and level, probability × impact, risk, node, status, owner and response. A branch print lists only its own risks.
- **File**: the native `.wbs.json` has an optional `risks` list (see Team for the file format). The AI prompt and schema describe `risks`, so an AI can produce them.

## Node panel

A click on a node opens the **node panel** at the right (on phones a sheet below the chart, which gets shorter so the selected node stays in view), in place of a floating menu. It shows the node's **name** and effort (and actual and remaining in the Progress view) with Apply and Cancel, the **actions** (`+ Package`, `+ Activity`, Mark done or Reopen, Print branch, Delete), who is **responsible**, and the node's **risks** with Add risk and a pencil and trash on each. Responsible, risks and the actions act at once; name and effort are one undo step on Apply. F2, Enter or a double-click put the cursor in the name field; a node you just added opens there with its name selected, and Escape or Cancel removes it again. Delete and marking a package done ask first.

The panel follows the selection. The × closes it until the next click on the chart, Escape on the chart deselects, and it steps aside while the settings, risk or team panel or the print dialog is open. It does not open while a node is being dragged.

## Progress and plan variance

The **Progress** view records actual and remaining effort per activity; an activity is done when its remaining effort is set to 0. Each box shows `actual / forecast · percent`, where forecast = actual + remaining. In a box too narrow for that, a done activity says its figure once (`11 · 100%`) so the percent stays.

- **Markers**: a yellow `+N` pill marks effort beyond the plan, a green `−N` pill effort saved against it. An activity shows one of the two; a package adds up the overruns and the savings of its activities separately (`+3 −1`), so a package that ends on plan can still show both.
- **Node panel**: the forecast line adds `+N over plan` and `−N under plan`.
- **Toolbar summary and PDF heading**: `Project 73% · Forecast 45.5 pd · +4.5 over plan · −2 under plan`.
- **PDF and accessibility**: the PDF draws the same pills in gray; the accessible label of a box says "3 person-days over plan, 1 person-day under plan".

## Team

The project can have a team: members with a name and an optional role. Any node can name one member as **responsible**, and a risk can name one as its **owner**.

- **Team panel** (people button, one of the right panels; opening it closes settings and risks): the list of members with their role and what they hold ("2 nodes · 1 risk"); under it, **Responsible for** the selected node, a dropdown of the members or *Nobody*, and **Add member**. The form opens only from that button or a member's pencil. A new member is only added to the team; pick them in the dropdown to assign them. The trash removes a member after a confirmation that says how many nodes and risks lose them; undo brings all of it back. Every change is an undo step.
- **On the chart**: a node with a responsible is one row taller and shows the full name under its name, right-aligned, above a thin line (cut with an ellipsis when long; the role is in the tooltip and the accessible label says "responsible …"). The PDF draws the same row.
- **Risk owner**: the risk form's Owner is a dropdown of the team; the PDF risk table prints the owner's name.
- **File**: the native `.wbs.json` has an optional `team` list, `responsible` on nodes and `owner` on risks, both member ids. A file naming someone who is not in its team is refused with a message. The AI prompt and schema describe the team. The format is **version 1 and frozen** (see `docs/SPEC.md`): it only grows by optional fields, and `tests/format-v1.test.ts` keeps a fixture file opening and writing back unchanged.

## Layout

```
src/model/     tree, numbering, levels, risks, team; edit-commands/ (commands, undo; risks/, team/), calc/ (effort, roll-up, progress, risk)
src/present/   text formatting and wrapping shared by screen and PDF
src/layout/    layout engine
src/files/     formats/ (json, outline, risk and team parsers), ai/ (prompt and JSON Schema for AI tools), storage/ (autosave), samples/
src/chart/     svg chart, zoom/pan; render/ (drawing), input/ (pointer, keys, drag and drop)
src/panels/    node, settings, risk and team panels (list, form), shared delete confirmation
src/ui/        DOM helpers, message bar
src/print/     engine/ (tiling, risk rows; drawing/, meta/), pdf/ (export, risk pages), dialog/ (print panel)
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

Storage on the shared origin: the app keeps its autosave in IndexedDB `wbs-builder` and `localStorage` `wbs-builder-pending`, and a one-time hint flag in `localStorage` `wbs-builder-backup-hint` (the "kept in this browser only" message after a first edit), and the theme in `localStorage` `npt-theme` (`seiji` = light, `kon` = dark), which every tool on nicolasplaintools.com shares; the old `theme` key (`light`/`dark`) is still read. Projects autosaved on an earlier `*.pages.dev` address stay there (browsers keep storage per origin); use Save to a file to move them.
