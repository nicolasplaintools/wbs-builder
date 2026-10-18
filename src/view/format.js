import { toUnit } from '../model/rollup.js';

// stored units are 'pd' and 'ph'; people see them spelled out
export const UNIT_NAMES = { pd: ['person-day', 'person-days'], ph: ['person-hour', 'person-hours'] };
export const unitName = (unit, value = 2) => UNIT_NAMES[unit][value === 1 ? 0 : 1];

// activity effort as entered: "3 person-days", "1 person-hour", "1.5 person-days"
export const fmtEffort = (e) => {
  if (!e) return '–';
  const v = Number(e.value.toFixed(2));
  return `${v} ${unitName(e.unit, v)}`;
};

// rolled-up total in the display unit, one decimal: "13.0 person-days"
export const fmtTotal = (hours, unit, hoursPerDay) => {
  const v = toUnit(hours, unit, hoursPerDay);
  return `${v.toFixed(1)} ${unitName(unit, v)}`;
};
