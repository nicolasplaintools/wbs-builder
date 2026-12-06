# Spec: WBS builder

The living specification is kept in the shared Claude doc:
https://claude.ai/artifact/ApDNrb7eXoFnWfDE2FgJxC

Summary of v1: create/load a WBS (`.wbs.json` or indented outline), edit packages and activities on the chart,
automatic effort roll-up and numbering, zoom/pan, collapse by level, PDF printing of the chart or a subtree
across multiple sheets, save to file and IndexedDB autosave.

Added since v1 (see the README for how they work):

- Progress view: actual and remaining effort per activity, status marks and progress bars, also in the PDF.
- AI-ready: two toolbar buttons copy a prompt fragment (format, structural rules, example, JSON Schema) and the JSON
  Schema alone, so any AI tool can produce a file the app opens. Both are built from the model's constants.
- Risk register: a risk belongs to one node and has a title, probability and impact (1 to 5), a status (open,
  mitigated, closed), an optional response and owner; the score (probability x impact) is derived, low up to 6, medium
  up to 12, high above. A side panel lists, adds, edits and deletes risks (delete asks first; every change is an undo
  step; deleting a node takes its risks along). Nodes with open risks show the highest open score of their branch in a
  badge on the chart.
- PDF: optional black and white risk badges on the nodes and a risk table on extra pages after the chart; a branch
  print lists only its own risks.
- File format: `.wbs.json` is version 2, with an optional `risks` list. Version 1 files are not read (the app is not
  in production, so no migration was written).
