# Spec: WBS builder

The living specification is kept in the shared Claude doc:
https://claude.ai/artifact/ApDNrb7eXoFnWfDE2FgJxC

Summary of v1: create/load a WBS (`.wbs.json` or indented outline), edit packages and activities on the chart,
automatic effort roll-up and numbering, zoom/pan, collapse by level, PDF printing of the chart or a subtree
across multiple sheets, save to file and IndexedDB autosave.

Added since v1 (see the README for how they work):

- Progress view: actual and remaining effort per activity, status marks and progress bars, also in the PDF.
- Node panel: a click on a node opens a right-hand panel (on phones a sheet below the chart) with the name and effort form,
  the node's actions, its responsible and its risks; it replaces the floating action bar and the edit popover. It follows
  the selection, steps aside for the other right panels and the print dialog, and stays shut while a node is dragged.
- Plan variance: a box shows `+N` for effort beyond its plan and `−N` for effort saved. A package adds up its
  activities' overruns and savings separately (`+3 −1`), so they never cancel out; the summary, the node panel, the
  screen-reader label and the PDF say the same.
- AI-ready: two toolbar buttons copy a prompt fragment (format, structural rules, example, JSON Schema) and the JSON
  Schema alone, so any AI tool can produce a file the app opens. Both are built from the model's constants.
- Risk register: a risk belongs to one node and has a title, probability and impact (1 to 5), a status (open,
  mitigated, closed), an optional response and owner (a team member); the score (probability x impact) is derived, low up to 6, medium
  up to 12, high above. A side panel lists, adds, edits and deletes risks (delete asks first; every change is an undo
  step; deleting a node takes its risks along). Nodes with open risks show the highest open score of their branch in a
  badge on the chart.
- PDF: optional black and white risk badges on the nodes and a risk table on extra pages after the chart; a branch
  print lists only its own risks.
- Team: the project has an optional team of members (name and optional role). Any node may name one member as
  responsible and a risk may name one as owner. A side panel (toolbar button) lists the team with what each member
  holds, assigns the selected node through a dropdown, and adds, edits and removes members (removing asks first, says
  how many nodes and risks lose them, and undo brings everything back). A new member is not assigned automatically.
  A node with a responsible shows the full name right-aligned on a strip under its name, with a thin line, on the
  chart and in the PDF. Not done: filtering by person, effort per person, inheriting the responsible from a parent.
- File format: `.wbs.json` is **version 1 and frozen**. It never went public, so the internal versions before it were
  folded into this one. It has optional `risks` and `team` lists, `responsible` on nodes and `owner` on risks (member
  ids; the app refuses ids that are not in the team); a node without a responsible and a risk without an owner have no
  such key. From now on the format only grows by optional fields that older files lack; changing what a field means,
  or making one required, needs a new version and a migration. `tests/format-v1.test.ts` with the file
  `tests/fixtures/format-v1.wbs.json` guards this: the file must keep opening and be written back byte for byte.
- Backup hint: after a person's first change the app says once, in the message bar, that the project is kept in this
  browser only and offers Save to file; it does not come back (remembered in `localStorage` `wbs-builder-backup-hint`).
