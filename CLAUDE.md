# WBS builder: working conventions

## Checks (run before saying a change is done)
- `npm run typecheck`, `npm run lint` (must have 0 errors), `npm test`, `npm run deps` (layer rules).
- `npm run knip` finds unused exports and files; run it after removing or moving code.
- Browser tests: `npm run build && npm run e2e`. The runner serves `dist/` and does NOT rebuild, so a stale build tests
  old code. `npm run e2e -- ID-prefix` runs only matching cases.
- `AUT-02`, `PRG-view` and `MOV-08` are timing-sensitive and have failed intermittently under CPU load, on code that
  did not touch them. Rerun alone before blaming a change; do not call a flake "pre-existing" without a comparison.

## Folders and layers (enforced by `.dependency-cruiser.cjs`)
Each folder of `src/` imports only itself and the folders in brackets:
- `i18n` (none): every text shown to a user, in `en/`, `ja/`, `es/` and `pt/`; a new text goes into all of them, not into the code that
  shows it. `model`, `present`, `files`, `chart`, `panels`, `print/*` may import it too
- `model` (none): the domain; editing in `edit-commands/`, calculations in `calc/`
- `present` (model): text formatting and wrapping shared by screen and PDF
- `layout` (model, present), `files` (model; `formats/`, `storage/`, `samples/`), `ui` (none)
- `chart` (model, present, layout; `render/` and `input/` do not import each other), `panels` (model, present,
  chart, ui)
- `print/engine` (model, present, layout), `print/pdf` (model, present, print/engine)
- `print/dialog` (model, chart, ui, print/engine, print/pdf); `print/pdf` is loaded with `import()` only
- `app` (everything; only `src/main.ts` imports it)

A new folder needs its rule in `ALLOWED` in `.dependency-cruiser.cjs`.
- `src/main.ts` only builds the `App` and attaches handlers. Keep it a few lines.
- `src/app/app.ts` holds project state and the operations on it; keyboard, toolbar, startup and readouts are separate
  modules that take the `App`. New behaviour goes in the module for its concern, not into `main.ts`.

## Code style (enforced by ESLint)
- Every `if`/`else`/`for`/`while` body has braces (`curly: all`); `else` goes on its own line after `}` (Stroustrup), and a block's statements always sit on their own indented lines (`brace-style` without `allowSingleLine`), so no `if (x) { y(); }` on one line.
- Files at most 400 code lines (blank lines and comments do not count), lines at most 120 characters, at most 15 imports per module in `src/`.
- A function is at most 50 code lines (`max-lines-per-function`, an error; nested functions count, so large closures
  become classes of small methods), `complexity` is at most 10, `max-depth` 3 and `max-params` 4 (all errors; group extra
  parameters into an object). Prefer early returns and lookup tables (an object or array of handlers) over long `if`/`else if` chains; do not use `switch`
  (fall-through, shared block scope). sonarjs rules (cognitive complexity 15 …) are errors too, and so are
  `no-unnecessary-condition`, `no-deprecated` and `no-dynamic-delete`. Lint has no warnings: fix the code, or disable a
  rule on that line with a reason.
- No bare numbers in `src/model`, `src/files` and `src/app` (`@typescript-eslint/no-magic-numbers`, error; 0, 1, 2 and -1 are
  allowed): name them as constants. The drawing code (chart, panels, ui, present, print, layout) is exempt.
- The model's words (node types, views, effort units, statuses) are constants with short names in `src/model/vocab.ts`
  (`ACT`, `ELEM`, `PLAN`, `PROG`, `PH`, `PD`, `DONE`…); the print options' words (scope, content, orientation, scale
  mode) are in `src/print/engine/words.ts` (`BRANCH`, `WHOLE`, `FULL`, `FIT`…). Compare and store through them, never as bare
  strings (ESLint `no-restricted-syntax`, list in `eslint.config.js`). A new word of that kind goes into its file first.
  Tests and scripts may use literals.
- DOM ids looked up with `byId`/`$` are the `DomId` union in `src/ui/dom.ts` (a typo is a compile error;
  `tests/dom-ids.test.ts` checks each exists in `index.html`). A new id goes into the union first.
- Anything with state or a lifecycle (a panel, a parser, a command, a painter) is a class, one class per file
  (`max-classes-per-file`); the file also holds the small helper functions it needs. Pure functions over plain data
  (`model/`, `present/text`, `print/engine/tiling`, the `app/` wiring that installs handlers) stay functions. Public
  `createX`/`addElement`-style functions may wrap a class so callers do not change.
- Untrusted input (files, storage) is validated at the edge. `Tree.nodes` is typed `WbsNode | undefined` per id, so a
  lookup must be checked (or go through `node(tree, id)`, which throws). `noUncheckedIndexedAccess` is off, so array
  indexes are not checked by the compiler: where an index can miss, say so in the type.

## Commits
Small, one concern each. Run the checks above first.
