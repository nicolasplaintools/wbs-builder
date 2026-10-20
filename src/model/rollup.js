// Effort roll-up. Effort is stored as entered and converted at display time.
import { node } from './tree.js';

export const hoursOf = (effort, hoursPerDay) =>
  effort ? effort.value * (effort.unit === 'pd' ? hoursPerDay : 1) : 0;

// -> Map id -> { hours, incomplete, rough }
//   rough: the total includes a rough estimate (a planning package's own, or one below)
//   only activities carry effort; packages just add up what is below them (a planning package has none yet)
//   incomplete: effort is missing below - an activity without estimate (counted as 0) or a planning package without activities
export function rollup(tree) {
  const out = new Map();
  const { hoursPerDay } = tree.settings;
  const walk = (id) => {
    const n = node(tree, id);
    let r;
    if (n.type === 'activity') {
      r = { hours: hoursOf(n.effort, hoursPerDay), incomplete: n.effort === null, rough: false };
    } else if (n.children.length === 0) {
      const rough = !!n.roughEffort && id !== tree.rootId;
      r = { hours: rough ? hoursOf(n.roughEffort, hoursPerDay) : 0, incomplete: id !== tree.rootId && !rough, rough };
    } else {
      r = { hours: 0, incomplete: false, rough: false };
      for (const c of n.children) {
        const cr = walk(c);
        r.hours += cr.hours;
        r.incomplete ||= cr.incomplete;
        r.rough ||= cr.rough;
      }
    }
    out.set(id, r);
    return r;
  };
  walk(tree.rootId);
  return out;
}

// hours -> number in the unit, rounded half up to two decimals from the exact value (+ 0 turns -0 into 0)
export function toUnit(hours, unit, hoursPerDay) {
  const v = unit === 'pd' ? hours / hoursPerDay : hours;
  return Math.round((v + Number.EPSILON * Math.sign(v)) * 100) / 100 + 0;
}
