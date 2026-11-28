// Layers, lowest first. A layer may import itself and the layers listed for it, nothing above:
//   model   the domain: tree, commands, progress. Imports nothing else.
//   layout  node boxes and edges from a tree         -> model
//   io      files, outline text, autosave            -> model
//   print   printable model, tiling, PDF             -> model, layout, view/format* (text formatting only)
//   view    SVG chart, panels, overlays              -> model, layout, print
//   app     wiring: state, keyboard, toolbar, startup -> everything; only main.ts imports it
// Run with `npm run deps`.
const layer = (from, forbidden, name, comment) => ({
  name,
  comment,
  severity: 'error',
  from: { path: `^src/${from}/` },
  to: { path: forbidden },
});

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    { name: 'no-circular', severity: 'error', comment: 'Modules must not import each other in a ring.',
      from: {}, to: { circular: true } },
    layer('model', '^src/(layout|files|print|view|chart|ui|panels|app)/', 'model-is-pure', 'The domain knows nothing of its users.'),
    layer('layout', '^src/(files|print|view|chart|ui|panels|app)/', 'layout-uses-model-only', 'Layout is computed from the tree alone.'),
    layer('files', '^src/(layout|print|view|chart|ui|panels|app)/', 'files-use-model-only', 'Files and storage know only the model.'),
    { name: 'print-not-ui', severity: 'error', comment: 'Printing does not depend on the UI.',
      from: { path: '^src/print/(engine|pdf)/' },
      to: { path: '^src/(files|app|chart|ui|panels)/|^src/print/dialog/' } },
    layer('(chart|ui|panels|print/dialog)', '^src/(files|app)/', 'view-not-app', 'Views take their data and callbacks; they do not reach into the app.'),
    { name: 'only-main-imports-app', severity: 'error', comment: 'src/app is the top layer.',
      from: { path: '^src/', pathNot: '^src/(main\\.ts|app/)' }, to: { path: '^src/app/' } },
    { name: 'src-not-tests', severity: 'error', comment: 'Shipped code never depends on tests or scripts.',
      from: { path: '^src/' }, to: { path: '^(tests|scripts)/' } },
  ],
  options: {
    tsConfig: { fileName: 'tsconfig.json' },
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '\\.d\\.ts$' },
    enhancedResolveOptions: { extensions: ['.ts', '.js'], mainFields: ['module', 'main'] },
  },
};
