import { toUnit, type Roll } from '../model/calc/rollup.js';
import type { Effort, Kind, Unit } from '../model/tree.js';
import { PP } from '../model/vocab.js';

// stored units are 'pd' and 'ph'; people see them spelled out
export const UNIT_NAMES: Record<Unit,
  [string, string]> = { pd: ['person-day', 'person-days'], ph: ['person-hour', 'person-hours'] };
export const unitName = (unit: Unit, value = 2): string => UNIT_NAMES[unit][value === 1 ? 0 : 1];

// every effort value: up to two decimals, no trailing zeros (0.01, 1.5, 2)
export const fmtNumber = (v: number): string => String(Math.round(v * 100) / 100 + 0);

// activity effort as entered: "3 person-days", "1 person-hour", "1.5 person-days"
export const fmtEffort = (e: Effort | null | undefined): string => {
  if (!e) {
    return '–';
  }
  const v = Number(fmtNumber(e.value));
  return `${v} ${unitName(e.unit, v)}`;
};

// rolled-up total in the display unit: "13 person-days", "4.5 person-days"
export const fmtTotal = (hours: number, unit: Unit, hoursPerDay: number): string => {
  const v = toUnit(hours, unit, hoursPerDay);
  return `${fmtNumber(v)} ${unitName(unit, v)}`;
};

// the total shown on an element: a planning package with a rough estimate reads "rough 10 person-days";
// an element whose total includes rough figures reads "~39 person-days"; a plain planning package shows none
export const fmtElementTotal = (kind: Kind, { hours, rough }: Pick<Roll, 'hours' | 'rough'>, unit: Unit,
  hoursPerDay: number): string => {
  if (kind === PP) {
    return rough ? `rough ${fmtTotal(hours, unit, hoursPerDay)}` : '';
  }
  return `${rough ? '~' : ''}${fmtTotal(hours, unit, hoursPerDay)}`;
};
