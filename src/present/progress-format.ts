// Words and figures for the Progress view: the effort line of a box, its description for screen readers, and the
// project summary in the toolbar.
import { toUnit } from '../model/calc/rollup.js';
import type { Progress } from '../model/calc/progress.js';
import type { Unit, WbsNode } from '../model/tree.js';
import { fmtNumber } from './format.js';
import { ACT, DONE, EST } from '../model/vocab.js';
import { estimateWidth } from './width.js';
import { msg } from '../i18n/index.js';

const shown = (hours: number, unit: Unit, hoursPerDay: number): string => fmtNumber(toUnit(hours, unit, hoursPerDay));

// "+2" in the shown unit; '' when it rounds to nothing
const signed = (sign: string, hours: number, unit: Unit, hoursPerDay: number): string => {
  const v = shown(hours, unit, hoursPerDay);
  return hours <= 1e-9 || v === '0' ? '' : `${sign}${v}`;
};

const MINUS = '\u2212';

// how much effort goes beyond the plan, as "+2" in the shown unit (for a package: the sum of its activities' overruns);
// '' when none does
export const overrunToken = (p: Progress, unit: Unit, hoursPerDay: number): string =>
  p.empty ? '' : signed('+', p.over, unit, hoursPerDay);

// how much effort is saved against the plan, as "−1"; '' when none is
export const underrunToken = (p: Progress, unit: Unit, hoursPerDay: number): string =>
  p.empty ? '' : signed(MINUS, p.under, unit, hoursPerDay);

// the marker of a box: "+3", "−1" or "+3 −1" (a package with both); '' when on plan
export const varianceToken = (p: Progress, unit: Unit, hoursPerDay: number): string =>
  [overrunToken(p, unit, hoursPerDay), underrunToken(p, unit, hoursPerDay)].filter(Boolean).join(' ');

// the effort line, longest first, so a box too narrow for the first can take the next: "3 / 7 pd · 43%", then without
// the unit, then without the percent. No percent while nothing is recorded; "?" when the remaining effort is a guess;
// "~" when a rough estimate is in the figures; a done one repeats no figure: "11 · 100%"
export function progressLines(p: Progress, unit: Unit, hoursPerDay: number): string[] {
  if (p.empty) {
    return ['–'];
  }
  const base = `${p.rough ? '~' : ''}${shown(p.actual, unit, hoursPerDay)} / ${shown(p.forecast, unit, hoursPerDay)}`
    + (p.needsEstimate ? '?' : '');
  const pct = p.actual > 0 || p.status === DONE ? ` · ${p.percent}%` : '';
  // when the work is done, actual and forecast are the same figure: say it once before giving up the percent
  const figure = `${p.rough ? '~' : ''}${shown(p.actual, unit, hoursPerDay)}`;
  const once = p.status === DONE && !p.needsEstimate ? [`${figure}${pct}`] : [];
  return [...new Set([`${base} ${msg.common.unitShort[unit]}${pct}`, `${base}${pct}`, ...once, base])];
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
    return msg.figures.noActivities;
  }
  const f = toUnit(p.forecast, unit, hoursPerDay);
  const spoken = msg.figures.spoken(shown(p.actual, unit, hoursPerDay),
    msg.common.amount(fmtNumber(f), f, unit), p.percent);
  const text = [spoken, msg.common.progressStatus[p.status]];
  if (p.needsEstimate && p.status !== EST) {
    text.push(msg.figures.someNeedEstimate);
  }
  const amount = (token: string): string => msg.common.amount(token.slice(1), Number(token.slice(1)), unit);
  const over = overrunToken(p, unit, hoursPerDay);
  const under = underrunToken(p, unit, hoursPerDay);
  if (over) {
    text.push(msg.figures.spokenOver(amount(over)));
  }
  if (under) {
    text.push(msg.figures.spokenUnder(amount(under)));
  }
  return msg.common.list(text);
}

// " · +5 over plan · −2 under plan" for what goes beyond and what stays below the plan, else nothing
const overNote = (p: Progress, unit: Unit, hoursPerDay: number): string => {
  const over = overrunToken(p, unit, hoursPerDay);
  const under = underrunToken(p, unit, hoursPerDay);
  return (over ? ` · ${msg.figures.overPlan(over)}` : '') + (under ? ` · ${msg.figures.underPlan(under)}` : '');
};

const forecastText = (p: Progress, unit: Unit, hoursPerDay: number): string =>
  msg.figures.forecast(shown(p.forecast, unit, hoursPerDay), msg.common.unitShort[unit]);

export function summaryText(root: Progress, unit: Unit, hoursPerDay: number): string {
  if (root.empty) {
    return msg.figures.noActivitiesTitle;
  }
  return `${msg.figures.project(root.percent)} · ${forecastText(root, unit, hoursPerDay)}`
    + overNote(root, unit, hoursPerDay);
}

// an activity shows its progress in the unit its effort was entered in, everything else in the display unit
export const progressUnit = (n: WbsNode, displayUnit: Unit): Unit =>
  (n.type === ACT ? (n.effort ?? n.actual ?? n.remaining)?.unit : undefined) ?? displayUnit;

// the longest effort line that fits in `room` px; the shortest one when none does
export function effortLine(p: Progress, unit: Unit, hoursPerDay: number, room: number): string {
  const lines = progressLines(p, unit, hoursPerDay);
  return lines.find((l) => estimateWidth(l) <= room) ?? lines[lines.length - 1];
}

// the sheet header of a Progress print: "Progress · 43% · Forecast 128 pd"
export function progressHeading(root: Progress, unit: Unit, hoursPerDay: number,
  what = msg.sheet.progress): string {
  return root.empty ? `${what} · ${msg.figures.noActivitiesTitle}`
    : `${what} · ${root.percent}% · ${forecastText(root, unit, hoursPerDay)}`
      + overNote(root, unit, hoursPerDay);
}
