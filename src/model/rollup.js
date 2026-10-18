// Effort roll-up. Effort is stored as entered and converted at display time.
import { node } from './tree.js';

export const hoursOf = (effort, hoursPerDay) =>
  effort ? effort.value * (effort.unit === 'pd' ? hoursPerDay : 1) : 0;

// -> Map id -> { hours, rough, incomplete }
//   rough: the total includes a rough top-down estimate somewhere below
//   incomplete: an activity below has no estimate (counted as 0)
export function rollup(tree) {
  const out = new Map();
  const { hoursPerDay } = tree.settings;
  const walk = (id) => {
    const n = node(tree, id);
    let r;
    if (n.type === 'activity') {
      r = { hours: hoursOf(n.effort, hoursPerDay), rough: false, incomplete: n.effort === null };
    } else if (n.children.length === 0) {
      r = { hours: hoursOf(n.roughEffort, hoursPerDay), rough: n.roughEffort !== null, incomplete: false };
    } else {
      r = { hours: 0, rough: false, incomplete: false };
      for (const c of n.children) {
        const cr = walk(c);
        r.hours += cr.hours;
        r.rough ||= cr.rough;
        r.incomplete ||= cr.incomplete;
      }
    }
    out.set(id, r);
    return r;
  };
  walk(tree.rootId);
  return out;
}

// hours -> number in the unit, rounded to one decimal
export function toUnit(hours, unit, hoursPerDay) {
  const v = unit === 'pd' ? hours / hoursPerDay : hours;
  return Math.round(v * 10) / 10;
}
