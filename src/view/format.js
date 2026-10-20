import { toUnit } from '../model/rollup.js';

// stored units are 'pd' and 'ph'; people see them spelled out
export const UNIT_NAMES = { pd: ['person-day', 'person-days'], ph: ['person-hour', 'person-hours'] };
export const unitName = (unit, value = 2) => UNIT_NAMES[unit][value === 1 ? 0 : 1];

// every effort value: up to two decimals, no trailing zeros (0.01, 1.5, 2)
export const fmtNumber = (v) => String(Math.round(v * 100) / 100 + 0);

// activity effort as entered: "3 person-days", "1 person-hour", "1.5 person-days"
export const fmtEffort = (e) => {
  if (!e) return '–';
  const v = Number(fmtNumber(e.value));
  return `${v} ${unitName(e.unit, v)}`;
};

// rolled-up total in the display unit: "13 person-days", "4.5 person-days"
export const fmtTotal = (hours, unit, hoursPerDay) => {
  const v = toUnit(hours, unit, hoursPerDay);
  return `${fmtNumber(v)} ${unitName(unit, v)}`;
};

// the total shown on an element: a planning package with a rough estimate reads "rough 10 person-days";
// an element whose total includes rough figures reads "~39 person-days"; a plain planning package shows none
export const fmtElementTotal = (kind, { hours, rough }, unit, hoursPerDay) => {
  if (kind === 'planningPackage') return rough ? `rough ${fmtTotal(hours, unit, hoursPerDay)}` : '';
  return `${rough ? '~' : ''}${fmtTotal(hours, unit, hoursPerDay)}`;
};
