// Words and figures for the Progress view: the effort line of a box, its description for screen readers, and the
// project summary in the toolbar.
import { toUnit } from '../model/rollup.js';
import type { Status, Progress } from '../model/progress.js';
import type { Unit, WbsNode } from '../model/tree.js';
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

const CHAR_WIDTH = 6.4; // approx. glyph width of 11.5 px tabular figures

// an activity shows its progress in the unit its effort was entered in, everything else in the display unit
export const progressUnit = (n: WbsNode, displayUnit: Unit): Unit =>
  (n.type === 'activity' ? (n.effort ?? n.actual ?? n.remaining)?.unit : undefined) ?? displayUnit;

// the longest effort line that fits in `room` px; the shortest one when none does
export function effortLine(p: Progress, unit: Unit, hoursPerDay: number, room: number): string {
  const lines = progressLines(p, unit, hoursPerDay);
  return lines.find((l) => l.length * CHAR_WIDTH <= room) ?? lines[lines.length - 1];
}

// the sheet header of a Progress print: "Progress · 43% · Forecast 128 pd"
export function progressHeading(root: Progress, unit: Unit, hoursPerDay: number, what = 'Progress'): string {
  return root.empty ? `${what} · No activities yet`
    : `${what} · ${root.percent}% · Forecast ${shown(root.forecast, unit, hoursPerDay)} ${unit}`;
}
