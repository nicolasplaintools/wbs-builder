// The progress rows of the edit popover (Progress view, activities): Actual, Remaining with its "auto" tag, and the
// live forecast line. The planned effort row stays where it is; its inputs feed the forecast.
import { parseEffortInput } from '../model/effort.js';
import { activityProgress } from '../model/progress.js';
import { hoursOf, toUnit } from '../model/rollup.js';
import type { ActivityNode, Effort, Tree, Unit } from '../model/tree.js';
import { h } from './dom.js';
import { fmtNumber, unitName } from './format.js';
import { overrunToken } from './progress-format.js';

export type ProgressRead =
  | { error: string; field: HTMLInputElement }
  | { error?: undefined; actual?: Effort | null; remaining?: Effort | null };

interface Planned { value: HTMLInputElement; unit: HTMLSelectElement }

// a stored value shown in the unit of the form
const shownIn = (e: Effort | null | undefined, unit: Unit, hoursPerDay: number): string => {
  if (!e) {
    return '';
  }
  return fmtNumber(e.unit === unit ? e.value : toUnit(hoursOf(e, hoursPerDay), unit, hoursPerDay));
};

export function createProgressFields(n: ActivityNode, t: Tree, planned: Planned) {
  const { hoursPerDay } = t.settings;
  const unit = (): Unit => planned.unit.value as Unit;
  const field = (name: string, label: string): HTMLInputElement => h('input',
    { type: 'text', inputmode: 'decimal', autocomplete: 'off', name, class: 'progress-input', 'aria-label': label });
  const actual = field('actual', 'Actual value');
  const remaining = field('remaining', 'Remaining value');
  actual.value = shownIn(n.actual, unit(), hoursPerDay);
  remaining.value = shownIn(n.remaining, unit(), hoursPerDay);
  const initial = { actual: actual.value, remaining: remaining.value };
  const suffix = h('span', { class: 'unit' });
  const suffix2 = h('span', { class: 'unit' });
  const auto = h('span', { class: 'auto', title: 'Worked out from the plan and the actual effort' }, 'auto');
  const forecast = h('p', { class: 'forecast', 'aria-live': 'polite' });

  const num = (input: HTMLInputElement): number | null | undefined => { // undefined: not a valid number
    const p = parseEffortInput(input.value);
    return p.error === undefined ? p.value : undefined;
  };
  const effortOf = (v: number | null | undefined): Effort | null => (v == null ? null : { value: v, unit: unit() });

  // the placeholder, the "auto" tag and the forecast follow what is typed
  function refresh(): void {
    suffix.textContent = suffix2.textContent = unit();
    suffix.title = suffix2.title = unitName(unit(), 2);
    auto.hidden = remaining.value.trim() !== '';
    const [p, a, r] = [num(planned.value), num(actual), num(remaining)];
    if (p === undefined || a === undefined || r === undefined) {
      forecast.textContent = ''; return;
    }
    const probe: ActivityNode = { ...n, effort: effortOf(p), actual: effortOf(a), remaining: effortOf(r) };
    const result = activityProgress(probe, hoursPerDay);
    const asUnit = (hours: number) => fmtNumber(toUnit(hours, unit(), hoursPerDay));
    remaining.placeholder = asUnit(Math.max(result.planned - result.actual, 0));
    forecast.textContent = `Forecast ${asUnit(result.forecast)} ${unit()} · ${result.percent}%`;
    const over = overrunToken(result, unit(), hoursPerDay);
    if (over) {
      forecast.append(' · ', h('span', { class: 'over' }, `${over} over plan`));
    }
  }
  for (const input of [planned.value, actual, remaining]) {
    input.addEventListener('input', refresh);
  }
  planned.unit.addEventListener('change', refresh);
  refresh();

  return {
    rows: [
      h('label', { class: 'row' }, h('span', {}, 'Actual'), actual, suffix),
      h('label', { class: 'row' }, h('span', {}, 'Remaining'), remaining, suffix2, auto),
      forecast,
    ],
    actual,
    // only what was changed is returned, so an untouched field keeps its stored value and unit
    read(): ProgressRead {
      const out: { actual?: Effort | null; remaining?: Effort | null } = {};
      for (const key of ['actual', 'remaining'] as const) {
        const input = key === 'actual' ? actual : remaining;
        if (input.value === initial[key]) {
          continue;
        }
        const parsed = parseEffortInput(input.value);
        if (parsed.error !== undefined) {
          return { error: parsed.error, field: input };
        }
        out[key] = effortOf(parsed.value);
      }
      return out;
    },
  };
}
