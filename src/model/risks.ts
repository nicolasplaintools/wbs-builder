// Risks: the scale, the checks on a risk's fields, and the score. A risk belongs to one node and the register is
// the tree's `risks` list.
import { ModelError, cleanName, type Risk, type RiskStatus, type Tree } from './tree.js';
import { CLOSED, MITIGATED, OPEN } from './vocab.js';
import { msg } from '../i18n/index.js';

export const RISK_MIN = 1;
export const RISK_MAX = 5; // probability and impact are whole numbers from RISK_MIN to RISK_MAX
export const RISK_STATUSES: readonly RiskStatus[] = [OPEN, MITIGATED, CLOSED];

export const validRating = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= RISK_MIN && v <= RISK_MAX;

export const isRiskStatus = (v: unknown): v is RiskStatus => RISK_STATUSES.includes(v as RiskStatus);

export const riskScore = (r: Pick<Risk, 'probability' | 'impact'>): number => r.probability * r.impact;

export function newRiskId(tree: Tree): string {
  const radix = 36;
  let n = tree.risks.length;
  let id: string;
  do {
    id = `r_${(++n).toString(radix)}`;
  }
  while (tree.risks.some((r) => r.id === id));
  return id;
}

export function risk(tree: Tree, id: string): Risk {
  const r = tree.risks.find((x) => x.id === id);
  if (!r) {
    throw new ModelError(`Unknown risk ${id}.`);
  }
  return r;
}

type Fields = Partial<Omit<Risk, 'id' | 'nodeId'>>;

const rating = (name: 'probability' | 'impact') => (v: unknown): number => {
  if (!validRating(v)) {
    throw new ModelError(msg.edit.rating(name, RISK_MIN, RISK_MAX));
  }
  return v;
};

// each field's check; it returns the cleaned value or throws ModelError
const text = (v: unknown): string => (typeof v === 'string' ? cleanName(v) : '');

const CHECKS: Record<keyof Fields, (v: unknown) => unknown> = {
  title: (v) => text(v) || fail(msg.edit.riskTitle),
  probability: rating('probability'),
  impact: rating('impact'),
  status: (v) => (isRiskStatus(v) ? v : fail(msg.edit.riskStatus)),
  response: text,
  owner: text,
};

function fail(message: string): never {
  throw new ModelError(message);
}

// the fields given, checked and cleaned (text is one line, cut like a name); throws ModelError
export function checkedFields(f: Fields): Fields {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(CHECKS) as (keyof Fields)[]) {
    if (f[key] !== undefined) {
      out[key] = CHECKS[key](f[key]);
    }
  }
  return out;
}

// how a score is called: up to RISK_LOW_MAX low, up to RISK_MEDIUM_MAX medium, above that high
const RISK_LOW_MAX = 6;
const RISK_MEDIUM_MAX = 12;
export type RiskLevel = 'low' | 'medium' | 'high';

export function riskLevel(score: number): RiskLevel {
  if (score <= RISK_LOW_MAX) {
    return 'low';
  }
  return score <= RISK_MEDIUM_MAX ? 'medium' : 'high';
}
