// Words and figures for the Progress view: the effort line of a box, its description for screen readers, and the
// project summary in the toolbar.
import { toUnit } from '../model/rollup.js';
import type { Status, Progress } from '../model/progress.js';
import type { Unit } from '../model/tree.js';
import { fmtNumber, unitName } from './format.js';

export const STATUS_TEXT: Record<Status, string> = {
  notStarted: 'not started',
  inProgress: 'in progress',
  done: 'done',
  needsEstimate: 'needs a remaining estimate',
};

const shown = (hours: number, unit: Unit, hoursPerDay: number): string => fmtNumber(toUnit(hours, unit, hoursPerDay));

// the effort line, longest first, so a box too narrow for the first can take the next: "3 / 7 pd · 43%", then without
// the unit, then without the percent. No percent while nothing is recorded; "?" when the remaining effort is a guess;
// "~" when a rough estimate is in the figures
export function progressLines(p: Progress, unit: Unit, hoursPerDay: number): string[] {
  if (p.empty) return ['–'];
  const base = `${p.rough ? '~' : ''}${shown(p.actual, unit, hoursPerDay)} / ${shown(p.forecast, unit, hoursPerDay)}`
    + (p.needsEstimate ? '?' : '');
  const pct = p.actual > 0 || p.status === 'done' ? ` · ${p.percent}%` : '';
  return [...new Set([`${base} ${unit}${pct}`, `${base}${pct}`, base])];
}

// "3 of 7 person-days, 43 percent, in progress"
export function progressDescription(p: Progress, unit: Unit, hoursPerDay: number): string {
  if (p.empty) return 'no activities yet';
  const f = toUnit(p.forecast, unit, hoursPerDay);
  const text = `${shown(p.actual, unit, hoursPerDay)} of ${fmtNumber(f)} ${unitName(unit, f)}, ${p.percent} percent, `
    + STATUS_TEXT[p.status];
  return p.needsEstimate && p.status !== 'needsEstimate' ? `${text}, some work needs a remaining estimate` : text;
}

export function summaryText(root: Progress, unit: Unit, hoursPerDay: number): string {
  if (root.empty) return 'No activities yet';
  return `Project ${root.percent}% · Forecast ${shown(root.forecast, unit, hoursPerDay)} ${unit}`;
}
