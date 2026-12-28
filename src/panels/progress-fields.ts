// The progress rows of the node panel (Progress view, activities): Actual, Remaining with its "auto" tag, and the
// live forecast line. The planned effort row stays where it is; its inputs feed the forecast.
import { parseEffortInput } from '../model/calc/effort.js';
import { activityProgress } from '../model/calc/progress.js';
import { hoursOf, toUnit } from '../model/calc/rollup.js';
import type { ActivityNode, Effort, Tree, Unit } from '../model/tree.js';
import { h } from '../ui/dom.js';
import { fmtNumber } from '../present/format.js';
import { overrunToken, underrunToken } from '../present/progress-format.js';
import { msg } from '../i18n/index.js';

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

const progressInput = (name: string, label: string): HTMLInputElement => h('input',
  { type: 'text', inputmode: 'decimal', autocomplete: 'off', name, class: 'progress-input', 'aria-label': label });

function numberIn(input: HTMLInputElement): number | null | undefined { // undefined: not a valid number
  const p = parseEffortInput(input.value);
  return p.error === undefined ? p.value : undefined;
}

export class ProgressFields {
  readonly actual = progressInput('actual', msg.node.actualValue);
  readonly rows: HTMLElement[];
  private readonly remaining = progressInput('remaining', msg.node.remainingValue);
  private readonly suffixes = [h('span', { class: 'unit' }), h('span', { class: 'unit' })];
  private readonly auto = h('span', { class: 'auto', title: msg.node.autoTitle }, msg.node.auto);
  private readonly forecast = h('p', { class: 'forecast', 'aria-live': 'polite' });
  private readonly hoursPerDay: number;
  private readonly initial: Record<'actual' | 'remaining', string>;

  constructor(private readonly n: ActivityNode, t: Tree, private readonly planned: Planned) {
    this.hoursPerDay = t.settings.hoursPerDay;
    this.actual.value = shownIn(n.actual, this.unit, this.hoursPerDay);
    this.remaining.value = shownIn(n.remaining, this.unit, this.hoursPerDay);
    this.initial = { actual: this.actual.value, remaining: this.remaining.value };
    this.watchInputs();
    this.refresh();
    this.rows = this.buildRows();
  }

  // everything the forecast depends on
  private watchInputs(): void {
    for (const input of [this.planned.value, this.actual, this.remaining]) {
      input.addEventListener('input', () => this.refresh());
    }
    this.planned.unit.addEventListener('change', () => this.refresh());
  }

  private buildRows(): HTMLElement[] {
    return [
      h('label', { class: 'row' }, h('span', {}, msg.node.actual), this.actual, this.suffixes[0]),
      h('label', { class: 'row' }, h('span', {}, msg.node.remaining), this.remaining, this.suffixes[1], this.auto),
      this.forecast,
    ];
  }

  // only what was changed is returned, so an untouched field keeps its stored value and unit
  read(): ProgressRead {
    const out: { actual?: Effort | null; remaining?: Effort | null } = {};
    for (const key of ['actual', 'remaining'] as const) {
      const input = this[key];
      if (input.value === this.initial[key]) {
        continue;
      }
      const parsed = parseEffortInput(input.value);
      if (parsed.error !== undefined) {
        return { error: parsed.error, field: input };
      }
      out[key] = this.effortOf(parsed.value);
    }
    return out;
  }

  private get unit(): Unit {
    return this.planned.unit.value as Unit;
  }

  private effortOf(v: number | null | undefined): Effort | null {
    return v == null ? null : { value: v, unit: this.unit };
  }

  // the placeholder, the "auto" tag and the forecast follow what is typed
  private refresh(): void {
    this.showUnits();
    this.auto.hidden = this.remaining.value.trim() !== '';
    this.showForecast();
  }

  private showUnits(): void {
    const { unit } = this;
    for (const suffix of this.suffixes) {
      suffix.textContent = msg.common.unitShort[unit];
      suffix.title = msg.common.unitName(unit, 2);
    }
  }

  // blank while a field holds something that is not a number
  private showForecast(): void {
    const { unit, hoursPerDay, forecast } = this;
    const [p, a, r] = [numberIn(this.planned.value), numberIn(this.actual), numberIn(this.remaining)];
    if (p === undefined || a === undefined || r === undefined) {
      forecast.textContent = '';
      return;
    }
    const probe: ActivityNode = { ...this.n, effort: this.effortOf(p), actual: this.effortOf(a),
      remaining: this.effortOf(r) };
    const result = activityProgress(probe, hoursPerDay);
    const asUnit = (hours: number): string => fmtNumber(toUnit(hours, unit, hoursPerDay));
    this.remaining.placeholder = asUnit(Math.max(result.planned - result.actual, 0));
    const figure = msg.figures.forecast(asUnit(result.forecast), msg.common.unitShort[unit]);
    forecast.textContent = `${figure} · ${result.percent}%`;
    const over = overrunToken(result, unit, hoursPerDay);
    const under = underrunToken(result, unit, hoursPerDay);
    if (over) {
      forecast.append(' · ', h('span', { class: 'over' }, msg.figures.overPlan(over)));
    }
    if (under) {
      forecast.append(' · ', h('span', { class: 'under' }, msg.figures.underPlan(under)));
    }
  }
}
