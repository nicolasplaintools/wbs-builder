// English: the print dialog and what the PDF says around the chart.
import { count } from './common.js';

export const print = {
  title: 'Print to PDF',
  drag: 'Drag to move',
  group: 'Print',
  whole: 'Whole chart',
  branch: 'This branch',
  branchNamed: (name: string): string => `This branch (${name})`,
  branchPick: 'This branch (select a package)',
  view: 'View',
  content: 'Content',
  contents: { full: 'WBS with activities and effort', effort: 'WBS with effort, no activities',
    names: 'Names and codes only' } as Record<'full' | 'effort' | 'names', string>,
  paper: 'Paper',
  landscape: 'Landscape',
  portrait: 'Portrait',
  scale: 'Scale',
  fitTo: 'Fit to',
  sheetsWideAfter: 'sheets wide',
  sheetsWide: 'Sheets wide',
  fixed: 'Fixed',
  percent: 'Scale percent',
  overlap: 'Overlap',
  includeRisks: 'Include risks',
  includeRisksCount: (n: number): string => `Include risks (${n})`,
  includeRisksNone: 'Include risks (none here)',
  create: 'Create PDF',
  createMany: (n: number): string => `Create PDF (${n} sheets)`,
  sheets: (n: number, cols: number, rows: number): string => `${count(n, 'sheet')}, ${cols} × ${rows}`,
  summary: (sheets: string, pt: string): string => `${sheets} · smallest text ${pt} pt`,
  preparing: 'Preparing…',
  progress: (i: number, n: number): string => `Sheet ${i} of ${n}…`,
  created: (name: string, sheets: number, riskPages: number): string =>  {
    const pages = riskPages ? ' and ' + count(riskPages, 'risk page') : '';
    return `Created ${name} (${count(sheets, 'sheet')}${pages}).`;
  },
  cancelled: 'Cancelled. No file was created.',
  failed: (why: string): string => `Could not create the PDF: ${why}`,
  fontFailed: (file: string, status: number): string => `Could not load the font ${file} (${status}).`,
  tooSmall: (pt: string, min: number): string => `Text would print at ${pt} pt, under the ${min} pt minimum. `,
  fitSheets: (n: number): string => `Fit to ${n} sheets wide`,
  moreSheets: 'More sheets keep it readable: ',
  largerPaper: 'Use a larger paper, or print one branch.',
  manySheets: (n: number): string => `This will create ${n} sheets, which takes a while and makes a large file. `
    + 'Use fewer sheets wide, a lower scale or one branch to get fewer; you can cancel while it runs.',
  missingGlyphs: (n: number, names: string[], more: boolean): string =>
    `${count(n, 'name')} (${names.join(', ')}${more ? ', …' : ''})`
    + ' use characters the PDF fonts do not have; they would print as blanks.',
};

export const sheet = {
  branchHeading: (branch: string, path: string[]): string => `${branch}, in ${path.join(' › ')}`,
  label: (label: string, date: string): string => `Sheet ${label} · ${date}`,
  progress: 'Progress',
  branchProgress: 'Progress of this branch',
  docTitle: (title: string, progress: boolean): string => `${title} (${progress ? 'WBS progress' : 'WBS'})`,
  inProgress: 'in progress',
  done: 'done',
  needsEstimate: 'needs a remaining estimate',
  barLegend: 'bar: share complete (actual ÷ forecast)',
  riskDate: (date: string): string => `Risks · ${date}`,
  register: 'Risk register',
  registerMore: 'Risk register (continued)',
  score: 'Score',
  rating: 'P × I',
  risk: 'Risk',
  node: 'Node',
  status: 'Status',
  owner: 'Owner',
  response: 'Response',
};
