// Words and figures for the Progress view: the effort line of a box, its description for screen readers, and the
// project summary in the toolbar.
import { toUnit } from '../model/calc/rollup.js';
import type { Status, Progress } from '../model/calc/progress.js';
import type { Unit, WbsNode } from '../model/tree.js';
import { fmtNumber, unitName } from './format.js';
import { ACT, DONE, EST } from '../model/vocab.js';

export const STATUS_TEXT: Record<Status, string> = {
  notStarted: 'not started',
  inProgress: 'in progress',
  done: 'done',
  needsEstimate: 'needs a remaining estimate',
};

const shown = (hours: number, unit: Unit, hoursPerDay: number): string => fmtNumber(toUnit(hours, unit, hoursPerDay));

// how far the forecast goes beyond the plan, as "+2" in the shown unit; '' when it does not (or nothing was planned)
export function overrunToken(p: Progress, unit: Unit, hoursPerDay: number): string {
  if (p.empty || p.planned <= 0 || p.forecast - p.planned <= 1e-9) {
    return '';
  }
  const v = shown(p.forecast - p.planned, unit, hoursPerDay);
  return v === '0' ? '' : `+${v}`;
}

// the effort line, longest first, so a box too narrow for the first can take the next: "3 / 7 pd · 43%", then without
// the unit, then without the percent. No percent while nothing is recorded; "?" when the remaining effort is a guess;
// "~" when a rough estimate is in the figures
export function progressLines(p: Progress, unit: Unit, hoursPerDay: number): string[] {
  if (p.empty) {
    return ['–'];
  }
  const base = `${p.rough ? '~' : ''}${shown(p.actual, unit, hoursPerDay)} / ${shown(p.forecast, unit, hoursPerDay)}`
    + (p.needsEstimate ? '?' : '');
  const pct = p.actual > 0 || p.status === DONE ? ` · ${p.percent}%` : '';
  return [...new Set([`${base} ${unit}${pct}`, `${base}${pct}`, base])];
}

// the bar along the bottom of a box, `width` px long and scaled to the forecast. Within the plan it is one piece. Over
// plan the planned part is a thin piece and the part beyond it a thicker one, so the step shows where the plan ended;
// `fill` is how much of each piece is actual work (the rest is the remaining effort)
export interface BarPiece { x: number; w: number; fill: number; thin: boolean }
export function barPieces(p: Progress, width: number): BarPiece[] {
  if (p.empty) {
    return [];
  }
  const over = p.planned > 0 && p.forecast - p.planned > 1e-9;
  if (!over) {
    return [{ x: 0, w: width, fill: (width * p.percent) / 100, thin: false }];
  }
  const planW = (width * p.planned) / p.forecast;
  const done = p.status === DONE ? width : Math.min((width * p.actual) / p.forecast, width);
  return [
    { x: 0, w: planW, fill: Math.min(done, planW), thin: true },
    { x: planW, w: width - planW, fill: Math.max(done - planW, 0), thin: false },
  ];
}

// y and height of one bar piece in a box `boxH` high (the bar hugs the bottom edge)
export function barRow(q: BarPiece, pieces: number, boxH: number): [number, number] {
  if (q.thin) {
    return [boxH - 5.5, 2];
  }
  return pieces > 1 ? [boxH - 6.5, 4] : [boxH - 6, 3];
}

// x and width of the marker just above the part beyond the plan, kept inside the bar's span [pad, pad + w]
export function overPill(token: string, piece: BarPiece, pad: number, w: number): { x: number; w: number } {
  const pw = Math.max(18, token.length * 5.6 + 8);
  return { x: Math.min(Math.max(pad + piece.x + piece.w / 2 - pw / 2, pad), pad + w - pw), w: pw };
}

// width of the "+N" pill of a collapsed node
export const collapsedWidth = (label: string): number => Math.max(18, label.length * 7 + 10);

// "3 of 7 person-days, 43 percent, in progress"
export function progressDescription(p: Progress, unit: Unit, hoursPerDay: number): string {
  if (p.empty) {
    return 'no activities yet';
  }
  const f = toUnit(p.forecast, unit, hoursPerDay);
  const text = `${shown(p.actual, unit, hoursPerDay)} of ${fmtNumber(f)} ${unitName(unit, f)}, ${p.percent} percent, `
    + STATUS_TEXT[p.status];
  const over = overrunToken(p, unit, hoursPerDay);
  const o = over ? `, ${over.slice(1)} ${unitName(unit, Number(over.slice(1)))} over plan` : '';
  return (p.needsEstimate && p.status !== EST ? `${text}, some work needs a remaining estimate` : text) + o;
}

// " · +5 over plan" when the forecast is beyond the plan, else nothing
const overNote = (p: Progress, unit: Unit, hoursPerDay: number): string => {
  const over = overrunToken(p, unit, hoursPerDay);
  return over ? ` · ${over} over plan` : '';
};

export function summaryText(root: Progress, unit: Unit, hoursPerDay: number): string {
  if (root.empty) {
    return 'No activities yet';
  }
  return `Project ${root.percent}% · Forecast ${shown(root.forecast, unit, hoursPerDay)} ${unit}`
    + overNote(root, unit, hoursPerDay);
}

const CHAR_WIDTH = 6.4; // approx. glyph width of 11.5 px tabular figures

// an activity shows its progress in the unit its effort was entered in, everything else in the display unit
export const progressUnit = (n: WbsNode, displayUnit: Unit): Unit =>
  (n.type === ACT ? (n.effort ?? n.actual ?? n.remaining)?.unit : undefined) ?? displayUnit;

// the longest effort line that fits in `room` px; the shortest one when none does
export function effortLine(p: Progress, unit: Unit, hoursPerDay: number, room: number): string {
  const lines = progressLines(p, unit, hoursPerDay);
  return lines.find((l) => l.length * CHAR_WIDTH <= room) ?? lines[lines.length - 1];
}

// the sheet header of a Progress print: "Progress · 43% · Forecast 128 pd"
export function progressHeading(root: Progress, unit: Unit, hoursPerDay: number, what = 'Progress'): string {
  return root.empty ? `${what} · No activities yet`
    : `${what} · ${root.percent}% · Forecast ${shown(root.forecast, unit, hoursPerDay)} ${unit}`
      + overNote(root, unit, hoursPerDay);
}
