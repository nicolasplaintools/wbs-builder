import { toUnit } from '../model/rollup.js';

// activity effort as entered: "3 pd", "12 ph", "1.5 pd"
export const fmtEffort = (e) => (e ? `${Number(e.value.toFixed(2))} ${e.unit}` : '–');

// rolled-up total in the display unit, one decimal: "13.0 pd"
export const fmtTotal = (hours, unit, hoursPerDay) => `${toUnit(hours, unit, hoursPerDay).toFixed(1)} ${unit}`;
