// English: words used in more than one place (units, statuses, kinds) and the figures made from them.
type Unit = 'pd' | 'ph';

const UNIT_NAMES: Record<Unit, [string, string]> = {
  pd: ['person-day', 'person-days'], ph: ['person-hour', 'person-hours'],
};
const unitName = (unit: Unit, value: number): string => UNIT_NAMES[unit][value === 1 ? 0 : 1];
export const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

export const common = {
  decimal: '.' as string,
  unitName,
  unitShort: { pd: 'pd', ph: 'ph' } as Record<Unit, string>,
  amount: (shown: string | number, value: number, unit: Unit): string => `${shown} ${unitName(unit, value)}`,
  list: (items: string[]): string => items.join(', '),
  apply: 'Apply',
  save: 'Save',
  cancel: 'Cancel',
  close: 'Close',
  delete: 'Delete',
  edit: 'Edit',
  undo: 'Undo',
  dismiss: 'Dismiss',
  plan: 'Plan',
  progress: 'Progress',
  name: 'Name',
  nobody: 'Nobody',
  responsible: 'Responsible',
  risks: 'Risks',
  team: 'Team',
  riskStatus: { open: 'open', mitigated: 'mitigated', closed: 'closed' } as
    Record<'open' | 'mitigated' | 'closed', string>,
  riskLevel: { low: 'low', medium: 'medium', high: 'high' } as Record<'low' | 'medium' | 'high', string>,
  progressStatus: {
    notStarted: 'not started', inProgress: 'in progress', done: 'done',
    needsEstimate: 'needs a remaining estimate',
  } as Record<'notStarted' | 'inProgress' | 'done' | 'needsEstimate', string>,
  kind: {
    project: 'project', summary: 'summary package', workPackage: 'work package',
    planningPackage: 'planning package', activity: 'activity',
  } as Record<'project' | 'summary' | 'workPackage' | 'planningPackage' | 'activity', string>,
};

export const figures = {
  rough: (total: string): string => `rough ${total}`,
  overPlan: (token: string): string => `${token} over plan`,
  underPlan: (token: string): string => `${token} under plan`,
  forecast: (figure: string, unit: string): string => `Forecast ${figure} ${unit}`,
  noActivities: 'no activities yet',
  noActivitiesTitle: 'No activities yet',
  project: (percent: number): string => `Project ${percent}%`,
  spoken: (actual: string, forecast: string, percent: number): string =>
    `${actual} of ${forecast}, ${percent} percent`,
  spokenOver: (amount: string): string => `${amount} over plan`,
  spokenUnder: (amount: string): string => `${amount} under plan`,
  someNeedEstimate: 'some work needs a remaining estimate',
};

export const defaults = {
  element: 'New element',
  activity: 'New activity',
  project: 'Project',
};
