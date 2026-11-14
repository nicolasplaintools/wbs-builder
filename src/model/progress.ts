// Progress maths: per-activity values and status, rolled up to every WBS element. Pure; all values in hours.
import { hoursOf } from './rollup.js';
import { node, type ActivityNode, type Tree } from './tree.js';

export type Status = 'notStarted' | 'inProgress' | 'done' | 'needsEstimate';

export interface Progress {
  planned: number; // P: the plan (a planning package's rough estimate counts here)
  actual: number; // A
  remaining: number; // R
  forecast: number; // F = A + R
  percent: number; // whole number, rounded down; 100 only when done
  status: Status; // elements are never 'needsEstimate': they carry the flag below
  needsEstimate: boolean; // this activity, or one below, has more actual than plan and no remaining
  rough: boolean; // the figures include a rough estimate
  empty: boolean; // nothing to show yet: no activities and no rough estimate
}

// % complete: A / F rounded down, never 100 unless the work is done; 0 when there is nothing to complete
function percentOf(actual: number, forecast: number, done: boolean): number {
  if (done) {
    return 100;
  }
  if (forecast <= 0) {
    return 0;
  }
  return Math.min(Math.floor((actual * 100) / forecast + 1e-9), 99);
}

// a remaining effort of exactly 0, stated by the user, is what makes an activity done
export const isDone = (n: ActivityNode): boolean => n.remaining?.value === 0;

export function activityProgress(n: ActivityNode, hoursPerDay: number): Progress {
  const planned = hoursOf(n.effort, hoursPerDay);
  const actual = hoursOf(n.actual, hoursPerDay);
  const stated = n.remaining ? hoursOf(n.remaining, hoursPerDay) : null;
  const remaining = stated ?? Math.max(planned - actual, 0);
  const forecast = actual + remaining;
  const done = isDone(n);
  const needsEstimate = !done && stated === null && actual > 0 && actual >= planned;
  const status: Status = done ? 'done' : needsEstimate ? 'needsEstimate' : actual > 0 ? 'inProgress' : 'notStarted';
  return { planned, actual, remaining, forecast, percent: percentOf(actual, forecast, done), status, needsEstimate,
    rough: false, empty: false };
}

interface Sums {
  planned: number;
  actual: number;
  remaining: number;
  activities: number;
  done: number;
  planning: number; // planning packages below, which still have work to plan
  needsEstimate: boolean;
  rough: boolean;
}

// -> Map id -> Progress, for every node
export function progressOf(tree: Tree): Map<string, Progress> {
  const out = new Map<string, Progress>();
  const { hoursPerDay } = tree.settings;
  const walk = (id: string): Sums => {
    const n = node(tree, id);
    if (n.type === 'activity') {
      const p = activityProgress(n, hoursPerDay);
      out.set(id, p);
      return { planned: p.planned, actual: p.actual, remaining: p.remaining, activities: 1,
        done: p.status === 'done' ? 1 : 0, planning: 0, needsEstimate: p.needsEstimate, rough: false };
    }
    const s: Sums = { planned: 0, actual: 0, remaining: 0, activities: 0, done: 0, planning: 0, needsEstimate: false,
      rough: false };
    if (n.children.length === 0) {
      if (id !== tree.rootId) {
        s.planning = 1;
      }
      if (n.roughEffort && id !== tree.rootId) { // a rough estimate is all plan and all remaining
        s.planned = hoursOf(n.roughEffort, hoursPerDay);
        s.remaining = s.planned;
        s.rough = true;
      }
    }
    for (const c of n.children) {
      const t = walk(c);
      s.planned += t.planned;
      s.actual += t.actual;
      s.remaining += t.remaining;
      s.activities += t.activities;
      s.done += t.done;
      s.planning += t.planning;
      s.needsEstimate ||= t.needsEstimate;
      s.rough ||= t.rough;
    }
    const forecast = s.actual + s.remaining;
    const done = s.activities > 0 && s.done === s.activities && s.planning === 0;
    out.set(id, { planned: s.planned, actual: s.actual, remaining: s.remaining, forecast,
      percent: percentOf(s.actual, forecast, done), status: done ? 'done' : s.actual > 0 ? 'inProgress' : 'notStarted',
      needsEstimate: s.needsEstimate, rough: s.rough, empty: s.activities === 0 && !s.rough });
    return s;
  };
  walk(tree.rootId);
  return out;
}
