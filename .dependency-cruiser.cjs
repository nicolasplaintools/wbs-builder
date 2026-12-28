// Each folder of src/ may import itself and the folders listed for it here, nothing else. app is the top layer.
//   i18n          the words of the interface, one folder per language
//   model         the domain: tree, editing (edit-commands/), calculations (calc/)
//   present       text formatting and wrapping shared by the screen and the PDF
//   layout        node boxes and edges from a tree
//   files         file formats, autosave, sample projects
//   ui            page helpers: DOM builder, message bar
//   chart         the SVG chart on screen and its input
//   panels        edit popover and settings panel
//   print/engine  printable model and sheet tiling
//   print/pdf     PDF export (large, so loaded on demand)
//   print/dialog  the print panel
// Run with `npm run deps`.
const ALLOWED = {
  i18n: [],
  model: ['i18n'],
  present: ['model', 'i18n'],
  layout: ['model', 'present'],
  files: ['model', 'i18n'],
  ui: [],
  chart: ['model', 'present', 'layout', 'i18n'],
  panels: ['model', 'present', 'chart', 'ui', 'i18n'],
  'print/engine': ['model', 'present', 'layout', 'i18n'],
  'print/pdf': ['model', 'present', 'print/engine', 'i18n'],
  'print/dialog': ['model', 'chart', 'ui', 'print/engine', 'print/pdf', 'i18n'],
};

const layers = Object.entries(ALLOWED).map(([folder, allowed]) => ({
  name: `${folder.replace('/', '-')}-imports`,
  comment: `${folder} may import only: ${[folder, ...allowed].join(', ')}.`,
  severity: 'error',
  from: { path: `^src/${folder}/` },
  to: { path: '^src/', pathNot: `^src/(${[folder, ...allowed].join('|')})/` },
}));

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    { name: 'no-circular', severity: 'error', comment: 'Modules must not import each other in a ring.',
      from: {}, to: { circular: true } },
    ...layers,
    { name: 'chart-render-not-input', severity: 'error', comment: 'Drawing the chart does not depend on its input.',
      from: { path: '^src/chart/render/' }, to: { path: '^src/chart/input/' } },
    { name: 'chart-input-not-render', severity: 'error', comment: 'Chart input does not depend on node drawing.',
      from: { path: '^src/chart/input/' }, to: { path: '^src/chart/render/' } },
    { name: 'pdf-on-demand', severity: 'error', comment: 'The PDF code is large: load it with import() only.',
      from: { path: '^src/', pathNot: '^src/print/pdf/' }, to: { path: '^src/print/pdf/', dynamic: false } },
    { name: 'only-main-imports-app', severity: 'error', comment: 'src/app is the top layer.',
      from: { path: '^src/', pathNot: '^src/(main\\.ts|app/)' }, to: { path: '^src/app/' } },
    { name: 'known-folders', severity: 'error', comment: 'A new folder of src/ needs its rule in ALLOWED.',
      from: { path: '^src/', pathNot: `^src/((${Object.keys(ALLOWED).join('|')}|app)/|[^/]+$)` }, to: {} },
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
