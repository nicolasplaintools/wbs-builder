// Effort roll-up. Effort is stored as entered and converted at display time.
import { roundHundredths } from './effort.js';
import { node, type Effort, type Tree, type Unit } from '../tree.js';
import { ACT, PD } from '../vocab.js';

export interface Roll { hours: number; incomplete: boolean; rough: boolean }

export const hoursOf = (effort: Effort | null | undefined, hoursPerDay: number): number =>
  effort ? effort.value * (effort.unit === PD ? hoursPerDay : 1) : 0;

// -> Map id -> { hours, incomplete, rough }
//   rough: the total includes a rough estimate (a planning package's own, or one below)
//   only activities carry effort; packages just add up what is below them (a planning package has none yet)
//   incomplete: effort is missing below - an activity without estimate (counted as 0) or a planning package without
// activities
export function rollup(tree: Tree): Map<string, Roll> {
  const out = new Map<string, Roll>();
  const { hoursPerDay } = tree.settings;
  const walk = (id: string): Roll => {
    const n = node(tree, id);
    let r: Roll;
    if (n.type === ACT) {
      r = { hours: hoursOf(n.effort, hoursPerDay), incomplete: n.effort === null, rough: false };
    }
    else if (n.children.length === 0) {
      const rough = !!n.roughEffort && id !== tree.rootId;
      r = { hours: rough ? hoursOf(n.roughEffort, hoursPerDay) : 0, incomplete: id !== tree.rootId && !rough, rough };
    }
    else {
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
export function toUnit(hours: number, unit: Unit, hoursPerDay: number): number {
  const v = unit === PD ? hours / hoursPerDay : hours;
  return roundHundredths(v + Number.EPSILON * Math.sign(v));
}
