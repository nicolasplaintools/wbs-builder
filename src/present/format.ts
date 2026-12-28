import { toUnit, type Roll } from '../model/calc/rollup.js';
import type { Effort, Kind, Unit } from '../model/tree.js';
import { PP } from '../model/vocab.js';
import { msg } from '../i18n/index.js';

// every effort value: up to two decimals, no trailing zeros (0.01, 1.5, 2)
const rounded = (v: number): number => Math.round(v * 100) / 100 + 0;
export const fmtNumber = (v: number): string => String(rounded(v)).replace('.', msg.common.decimal);

// activity effort as entered: "3 person-days", "1 person-hour", "1.5 person-days"
export const fmtEffort = (e: Effort | null | undefined): string => {
  if (!e) {
    return '–';
  }
  return msg.common.amount(fmtNumber(e.value), rounded(e.value), e.unit);
};

// rolled-up total in the display unit: "13 person-days", "4.5 person-days"
export const fmtTotal = (hours: number, unit: Unit, hoursPerDay: number): string => {
  const v = toUnit(hours, unit, hoursPerDay);
  return msg.common.amount(fmtNumber(v), v, unit);
};

// the total shown on an element: a planning package with a rough estimate reads "rough 10 person-days";
// an element whose total includes rough figures reads "~39 person-days"; a plain planning package shows none
export const fmtElementTotal = (kind: Kind, { hours, rough }: Pick<Roll, 'hours' | 'rough'>, unit: Unit,
  hoursPerDay: number): string => {
  if (kind === PP) {
    return rough ? msg.figures.rough(fmtTotal(hours, unit, hoursPerDay)) : '';
  }
  return `${rough ? '~' : ''}${fmtTotal(hours, unit, hoursPerDay)}`;
};
