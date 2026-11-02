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

export interface EffortParts { before: string; over: string; after: string }

// how far the forecast goes beyond the plan, as "+2" in the shown unit; '' when it does not (or nothing was planned)
export function overrunToken(p: Progress, unit: Unit, hoursPerDay: number): string {
  if (p.empty || !(p.planned > 0) || p.forecast - p.planned <= 1e-9) return '';
  const v = shown(p.forecast - p.planned, unit, hoursPerDay);
  return v === '0' ? '' : `+${v}`;
}

// the effort line in three parts so the overrun can be drawn on its own, longest first, so a box too narrow for the
// first can take the next: "3 / 7 pd +2 · 43%", then without the unit, then without the percent. No percent while
// nothing is recorded; "?" when the remaining effort is a guess; "~" when a rough estimate is in the figures
export function effortCandidates(p: Progress, unit: Unit, hoursPerDay: number): EffortParts[] {
  if (p.empty) return [{ before: '–', over: '', after: '' }];
  const base = `${p.rough ? '~' : ''}${shown(p.actual, unit, hoursPerDay)} / ${shown(p.forecast, unit, hoursPerDay)}`
    + (p.needsEstimate ? '?' : '');
  const over = overrunToken(p, unit, hoursPerDay);
  const gap = over ? ' ' : '';
  const pct = p.actual > 0 || p.status === 'done' ? ` · ${p.percent}%` : '';
  const all: EffortParts[] = [
    { before: `${base} ${unit}${gap}`, over, after: pct },
    { before: `${base}${gap}`, over, after: pct },
    { before: `${base}${gap}`, over, after: '' },
  ];
  const text = (q: EffortParts) => q.before + q.over + q.after;
  return all.filter((q, i) => all.findIndex((r) => text(r) === text(q)) === i);
}

export const progressLines = (p: Progress, unit: Unit, hoursPerDay: number): string[] =>
  effortCandidates(p, unit, hoursPerDay).map((q) => q.before + q.over + q.after);

// "3 of 7 person-days, 43 percent, in progress"
export function progressDescription(p: Progress, unit: Unit, hoursPerDay: number): string {
  if (p.empty) return 'no activities yet';
  const f = toUnit(p.forecast, unit, hoursPerDay);
  const text = `${shown(p.actual, unit, hoursPerDay)} of ${fmtNumber(f)} ${unitName(unit, f)}, ${p.percent} percent, `
    + STATUS_TEXT[p.status];
  const over = overrunToken(p, unit, hoursPerDay);
  const o = over ? `, ${over.slice(1)} ${unitName(unit, Number(over.slice(1)))} over plan` : '';
  return (p.needsEstimate && p.status !== 'needsEstimate' ? `${text}, some work needs a remaining estimate` : text) + o;
}

// " · +5 over plan" when the forecast is beyond the plan, else nothing
const overNote = (p: Progress, unit: Unit, hoursPerDay: number): string => {
  const over = overrunToken(p, unit, hoursPerDay);
  return over ? ` · ${over} over plan` : '';
};

export function summaryText(root: Progress, unit: Unit, hoursPerDay: number): string {
  if (root.empty) return 'No activities yet';
  return `Project ${root.percent}% · Forecast ${shown(root.forecast, unit, hoursPerDay)} ${unit}`
    + overNote(root, unit, hoursPerDay);
}

const CHAR_WIDTH = 6.4; // approx. glyph width of 11.5 px tabular figures

// an activity shows its progress in the unit its effort was entered in, everything else in the display unit
export const progressUnit = (n: WbsNode, displayUnit: Unit): Unit =>
  (n.type === 'activity' ? (n.effort ?? n.actual ?? n.remaining)?.unit : undefined) ?? displayUnit;

// the longest effort line that fits in `room` px; the shortest one when none does
export function effortParts(p: Progress, unit: Unit, hoursPerDay: number, room: number): EffortParts {
  const lines = effortCandidates(p, unit, hoursPerDay);
  const len = (q: EffortParts) => q.before.length + q.over.length + q.after.length;
  return lines.find((q) => len(q) * CHAR_WIDTH <= room) ?? lines[lines.length - 1];
}

export function effortLine(p: Progress, unit: Unit, hoursPerDay: number, room: number): string {
  const q = effortParts(p, unit, hoursPerDay, room);
  return q.before + q.over + q.after;
}

// the sheet header of a Progress print: "Progress · 43% · Forecast 128 pd"
export function progressHeading(root: Progress, unit: Unit, hoursPerDay: number, what = 'Progress'): string {
  return root.empty ? `${what} · No activities yet`
    : `${what} · ${root.percent}% · Forecast ${shown(root.forecast, unit, hoursPerDay)} ${unit}`
      + overNote(root, unit, hoursPerDay);
}
