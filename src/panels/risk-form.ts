// The form of one risk in the risk panel: opened empty for a new risk or filled for an existing one. It checks what a
// form can check (a title), the model checks the rest; it never edits the project itself.
import type { NewRisk } from '../model/edit-commands/risk-commands.js';
import { RISK_MAX, RISK_MIN, RISK_STATUSES } from '../model/risks.js';
import { NAME_MAX, type Member, type Risk, type RiskStatus } from '../model/tree.js';
import { button } from '../ui/button.js';
import { h } from '../ui/dom.js';
import { OPEN } from '../model/vocab.js';

export interface RiskFormDeps {
  save: (fields: NewRisk, riskId: string | null) => void;
  cancel: () => void;
  team: () => Member[]; // who can own a risk
}

const BLANK: Omit<Risk, 'id' | 'nodeId'> = {
  title: '', probability: RISK_MIN, impact: RISK_MIN, status: OPEN, response: '', owner: '',
};

const RATING_HINT: Record<number, string> = { 1: 'very low', 2: 'low', 3: 'medium', 4: 'high', 5: 'very high' };

const text = (name: string, label: string): HTMLInputElement =>
  h('input', { type: 'text', name, 'aria-label': label, autocomplete: 'off', maxlength: String(NAME_MAX) });

function ratingSelect(name: string, label: string): HTMLSelectElement {
  const options: HTMLOptionElement[] = [];
  for (let v = RISK_MIN; v <= RISK_MAX; v++) {
    options.push(h('option', { value: v }, `${v} · ${RATING_HINT[v] ?? ''}`));
  }
  return h('select', { name, 'aria-label': label }, ...options);
}

export class RiskForm {
  readonly el = h('form', { class: 'side-form risk-form', hidden: '' });
  private readonly title = text('title', 'Title');
  private readonly probability = ratingSelect('probability', 'Probability');
  private readonly impact = ratingSelect('impact', 'Impact');
  private readonly status = h('select', { name: 'status', 'aria-label': 'Status' },
    ...RISK_STATUSES.map((s) => h('option', { value: s }, s)));
  private readonly response = text('response', 'Response');
  private readonly owner = h('select', { name: 'owner', 'aria-label': 'Owner' });
  private readonly noTeam = h('p', { class: 'risk-hint' },
    'No team yet: add members with the team button in the toolbar.');
  private readonly heading = h('strong');
  private readonly hint = h('p', { class: 'risk-hint' },
    'Click another node on the chart to attach the risk to it.');
  private readonly problem = h('p', { class: 'form-error', role: 'alert' });
  private riskId: string | null = null;

  // followsClicks: a click on another node on the chart moves a new risk there (the risk panel); in the node panel it
  // does not
  constructor(private readonly deps: RiskFormDeps, private readonly followsClicks = true) {
    this.el.append(this.heading, this.hint, this.field('Title', this.title),
      this.field('Probability', this.probability), this.field('Impact', this.impact), this.field('Status', this.status),
      this.field('Response (what is done about it)', this.response), this.field('Owner', this.owner), this.noTeam,
      this.problem,
      h('div', { class: 'actions' }, h('button', { type: 'submit' }, 'Save'),
        button('Cancel', () => deps.cancel())));
    this.el.addEventListener('submit', (e) => {
      e.preventDefault();
      this.submit();
    });
  }

  private field(label: string, input: HTMLElement): HTMLElement {
    return h('label', {}, label, input);
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  // true while the form is open for a risk that does not exist yet
  get isNew(): boolean {
    return this.isOpen && this.riskId === null;
  }

  // the heading names the node a new risk goes to; it changes when another node is picked
  retitle(heading: string): void {
    this.heading.textContent = heading;
  }

  // the risk being edited, or null for a new one or a closed form
  get editing(): string | null {
    return this.isOpen ? this.riskId : null;
  }

  open(heading: string, risk: Risk | null): void {
    this.riskId = risk ? risk.id : null;
    this.heading.textContent = heading;
    this.hint.hidden = risk !== null || !this.followsClicks;
    const r = risk ?? BLANK;
    this.title.value = r.title;
    this.probability.value = String(r.probability);
    this.impact.value = String(r.impact);
    this.status.value = r.status;
    this.response.value = r.response;
    this.fillOwners(r.owner);
    this.problem.textContent = '';
    this.el.hidden = false;
    this.title.focus();
  }

  // "Nobody" and the team members, with the owner picked
  private fillOwners(selected: string): void {
    this.owner.replaceChildren(h('option', { value: '' }, 'Nobody'),
      ...this.deps.team().map((m) => h('option', { value: m.id }, m.name)));
    this.owner.value = selected;
    this.noTeam.hidden = this.deps.team().length > 0;
  }

  close(): void {
    this.riskId = null;
    this.el.hidden = true;
  }

  private submit(): void {
    if (!this.title.value.trim()) {
      this.problem.textContent = 'A risk needs a title.';
      this.title.focus();
      return;
    }
    this.deps.save({
      title: this.title.value,
      probability: Number(this.probability.value),
      impact: Number(this.impact.value),
      status: this.status.value as RiskStatus,
      response: this.response.value,
      owner: this.owner.value,
    }, this.riskId);
  }
}
