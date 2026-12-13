// Progress maths: per-activity values and status, rolled up to every WBS element. Pure; all values in hours.
import { hoursOf } from './rollup.js';
import { node, type ActivityNode, type ElementNode, type Tree } from '../tree.js';
import { ACT, DONE, EST, TODO, WIP } from '../vocab.js';

export type Status = 'notStarted' | 'inProgress' | 'done' | 'needsEstimate';

export interface Progress {
  planned: number; // P: the plan (a planning package's rough estimate counts here)
  actual: number; // A
  remaining: number; // R
  forecast: number; // F = A + R
  over: number; // effort beyond the plan: the sum, over the activities below, of what each goes over its plan
  under: number; // effort saved: the sum of what each activity below comes in under its plan
  percent: number; // whole number, rounded down; 100 only when done
  status: Status; // elements are never 'needsEstimate': they carry the flag below
  needsEstimate: boolean; // this activity, or one below, has more actual than plan and no remaining
  rough: boolean; // the figures include a rough estimate
  empty: boolean; // nothing to show yet: no activities and no rough estimate
}

const PERCENT = 100;
const ROUNDING_GUARD = 1e-9; // float error (0.29 * 100 is 28.999…) must not round a whole percent down

// % complete: A / F rounded down, never 100 unless the work is done; 0 when there is nothing to complete
function percentOf(actual: number, forecast: number, done: boolean): number {
  if (done) {
    return PERCENT;
  }
  if (forecast <= 0) {
    return 0;
  }
  return Math.min(Math.floor((actual * PERCENT) / forecast + ROUNDING_GUARD), PERCENT - 1);
}

// a remaining effort of exactly 0, stated by the user, is what makes an activity done
export const isDone = (n: ActivityNode): boolean => n.remaining?.value === 0;

// how far an activity's forecast goes beyond (over) or stays below (under) its plan; nothing planned: no plan to miss
function variance(planned: number, forecast: number): { over: number; under: number } {
  if (planned <= 0 || Math.abs(forecast - planned) <= ROUNDING_GUARD) {
    return { over: 0, under: 0 };
  }
  return { over: Math.max(forecast - planned, 0), under: Math.max(planned - forecast, 0) };
}

export function activityProgress(n: ActivityNode, hoursPerDay: number): Progress {
  const planned = hoursOf(n.effort, hoursPerDay);
  const actual = hoursOf(n.actual, hoursPerDay);
  const stated = n.remaining ? hoursOf(n.remaining, hoursPerDay) : null;
  const remaining = stated ?? Math.max(planned - actual, 0);
  const forecast = actual + remaining;
  const done = isDone(n);
  const needsEstimate = !done && stated === null && actual > 0 && actual >= planned;
  const status: Status = done ? DONE : needsEstimate ? EST : actual > 0 ? WIP : TODO;
  return { planned, actual, remaining, forecast, ...variance(planned, forecast),
    percent: percentOf(actual, forecast, done), status, needsEstimate, rough: false, empty: false };
}

interface Sums {
  planned: number;
  actual: number;
  remaining: number;
  over: number;
  under: number;
  activities: number;
  done: number;
  planning: number; // planning packages below, which still have work to plan
  needsEstimate: boolean;
  rough: boolean;
}

const emptySums = (): Sums => ({ planned: 0, actual: 0, remaining: 0, over: 0, under: 0, activities: 0, done: 0,
  planning: 0, needsEstimate: false, rough: false });

const activitySums = (p: Progress): Sums => ({ planned: p.planned, actual: p.actual, remaining: p.remaining,
  over: p.over, under: p.under, activities: 1, done: p.status === DONE ? 1 : 0, planning: 0,
  needsEstimate: p.needsEstimate, rough: false });

// a childless element (not the project) is a planning package; a rough estimate is all plan and all remaining
function planningSums(n: ElementNode, hoursPerDay: number): Sums {
  const s = emptySums();
  s.planning = 1;
  if (n.roughEffort) {
    s.planned = hoursOf(n.roughEffort, hoursPerDay);
    s.remaining = s.planned;
    s.rough = true;
  }
  return s;
}

function addSums(s: Sums, t: Sums): void {
  s.planned += t.planned;
  s.actual += t.actual;
  s.remaining += t.remaining;
  s.over += t.over;
  s.under += t.under;
  s.activities += t.activities;
  s.done += t.done;
  s.planning += t.planning;
  s.needsEstimate ||= t.needsEstimate;
  s.rough ||= t.rough;
}

function groupProgress(s: Sums): Progress {
  const forecast = s.actual + s.remaining;
  const done = s.activities > 0 && s.done === s.activities && s.planning === 0;
  return { planned: s.planned, actual: s.actual, remaining: s.remaining, forecast, over: s.over, under: s.under,
    percent: percentOf(s.actual, forecast, done), status: done ? DONE : s.actual > 0 ? WIP : TODO,
    needsEstimate: s.needsEstimate, rough: s.rough, empty: s.activities === 0 && !s.rough };
}

// -> Map id -> Progress, for every node
export function progressOf(tree: Tree): Map<string, Progress> {
  const out = new Map<string, Progress>();
  const { hoursPerDay } = tree.settings;
  const walk = (id: string): Sums => {
    const n = node(tree, id);
    if (n.type === ACT) {
      const p = activityProgress(n, hoursPerDay);
      out.set(id, p);
      return activitySums(p);
    }
    const s = n.children.length === 0 && id !== tree.rootId ? planningSums(n, hoursPerDay) : emptySums();
    for (const c of n.children) {
      addSums(s, walk(c));
    }
    out.set(id, groupProgress(s));
    return s;
  };
  walk(tree.rootId);
  return out;
}
