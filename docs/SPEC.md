# Spec: WBS builder

The specification is kept in the shared Claude doc, which is the single source:
https://claude.ai/artifact/ApDNrb7eXoFnWfDE2FgJxC

Its tabs are the Spec (what the app does and how it is built), the Tests (the cases and their IDs) and Progress
(planned), the design the Progress feature was built from.

The README describes each feature for users and developers. Two rules live in the code and are guarded by tests:

- The `.wbs.json` file format is version 1 and frozen: it only grows by optional fields, and
  `tests/format-v1.test.ts` with `tests/fixtures/format-v1.wbs.json` fails if it changes.
- The layer and code-style rules are in `CLAUDE.md` and `.dependency-cruiser.cjs` (`npm run deps`, `npm run lint`).
