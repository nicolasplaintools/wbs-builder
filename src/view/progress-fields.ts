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

interface Fields {
  n: ActivityNode;
  hoursPerDay: number;
  planned: Planned;
  actual: HTMLInputElement;
  remaining: HTMLInputElement;
  suffixes: HTMLElement[];
  auto: HTMLElement;
  forecast: HTMLElement;
}

const unitOf = (f: Fields): Unit => f.planned.unit.value as Unit;
const effortOf = (f: Fields, v: number | null | undefined): Effort | null =>
  (v == null ? null : { value: v, unit: unitOf(f) });

const progressInput = (name: string, label: string): HTMLInputElement => h('input',
  { type: 'text', inputmode: 'decimal', autocomplete: 'off', name, class: 'progress-input', 'aria-label': label });

function numberIn(input: HTMLInputElement): number | null | undefined { // undefined: not a valid number
  const p = parseEffortInput(input.value);
  return p.error === undefined ? p.value : undefined;
}

// the placeholder, the "auto" tag and the forecast follow what is typed
function refresh(f: Fields): void {
  const unit = unitOf(f);
  for (const suffix of f.suffixes) {
    suffix.textContent = unit;
    suffix.title = unitName(unit, 2);
  }
  f.auto.hidden = f.remaining.value.trim() !== '';
  const [p, a, r] = [numberIn(f.planned.value), numberIn(f.actual), numberIn(f.remaining)];
  if (p === undefined || a === undefined || r === undefined) {
    f.forecast.textContent = '';
    return;
  }
  const probe: ActivityNode = { ...f.n, effort: effortOf(f, p), actual: effortOf(f, a), remaining: effortOf(f, r) };
  const result = activityProgress(probe, f.hoursPerDay);
  const asUnit = (hours: number) => fmtNumber(toUnit(hours, unit, f.hoursPerDay));
  f.remaining.placeholder = asUnit(Math.max(result.planned - result.actual, 0));
  f.forecast.textContent = `Forecast ${asUnit(result.forecast)} ${unit} · ${result.percent}%`;
  const over = overrunToken(result, unit, f.hoursPerDay);
  if (over) {
    f.forecast.append(' · ', h('span', { class: 'over' }, `${over} over plan`));
  }
}

// only what was changed is returned, so an untouched field keeps its stored value and unit
function readFields(f: Fields, initial: Record<'actual' | 'remaining', string>): ProgressRead {
  const out: { actual?: Effort | null; remaining?: Effort | null } = {};
  for (const key of ['actual', 'remaining'] as const) {
    const input = f[key];
    if (input.value === initial[key]) {
      continue;
    }
    const parsed = parseEffortInput(input.value);
    if (parsed.error !== undefined) {
      return { error: parsed.error, field: input };
    }
    out[key] = effortOf(f, parsed.value);
  }
  return out;
}

export function createProgressFields(n: ActivityNode, t: Tree, planned: Planned) {
  const { hoursPerDay } = t.settings;
  const f: Fields = {
    n, hoursPerDay, planned,
    actual: progressInput('actual', 'Actual value'),
    remaining: progressInput('remaining', 'Remaining value'),
    suffixes: [h('span', { class: 'unit' }), h('span', { class: 'unit' })],
    auto: h('span', { class: 'auto', title: 'Worked out from the plan and the actual effort' }, 'auto'),
    forecast: h('p', { class: 'forecast', 'aria-live': 'polite' }),
  };
  f.actual.value = shownIn(n.actual, unitOf(f), hoursPerDay);
  f.remaining.value = shownIn(n.remaining, unitOf(f), hoursPerDay);
  const initial = { actual: f.actual.value, remaining: f.remaining.value };
  for (const input of [planned.value, f.actual, f.remaining]) {
    input.addEventListener('input', () => refresh(f));
  }
  planned.unit.addEventListener('change', () => refresh(f));
  refresh(f);

  return {
    rows: [
      h('label', { class: 'row' }, h('span', {}, 'Actual'), f.actual, f.suffixes[0]),
      h('label', { class: 'row' }, h('span', {}, 'Remaining'), f.remaining, f.suffixes[1], f.auto),
      f.forecast,
    ],
    actual: f.actual,
    read: (): ProgressRead => readFields(f, initial),
  };
}
