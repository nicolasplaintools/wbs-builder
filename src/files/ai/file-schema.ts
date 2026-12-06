// The JSON Schema (draft 2020-12) of the native file, built from the model's own constants so it follows the code.
// It states the shape only; the structural rules (see STRUCTURE_RULES in ai-prompt.ts) are checked by the file parser.
import { RISK_MAX, RISK_MIN, RISK_STATUSES } from '../../model/risks.js';
import { MAX_HOURS_PER_DAY, NAME_MAX, UNITS } from '../../model/tree.js';
import { ACT, ELEM, PLAN, PROG } from '../../model/vocab.js';
import { FORMAT, VERSION } from '../formats/file-format.js';

const effort = {
  type: 'object',
  properties: { value: { type: 'number', minimum: 0 }, unit: { enum: [...UNITS] } },
  required: ['value', 'unit'],
  additionalProperties: false,
};
const nullableEffort = { oneOf: [{ $ref: '#/$defs/effort' }, { type: 'null' }] };
const id = { type: 'string', minLength: 1 };
const name = { type: 'string', minLength: 1, maxLength: NAME_MAX };

const element = {
  type: 'object',
  properties: {
    id,
    type: { const: ELEM },
    name,
    children: { type: 'array', items: id },
    collapsed: { type: 'boolean' },
    roughEffort: nullableEffort,
    responsible: id,
  },
  required: ['id', 'type', 'name', 'children'],
  additionalProperties: false,
};

const activity = {
  type: 'object',
  properties: {
    id,
    type: { const: ACT },
    name,
    effort: nullableEffort,
    actual: nullableEffort,
    remaining: nullableEffort,
    responsible: id,
  },
  required: ['id', 'type', 'name'],
  additionalProperties: false,
};

const member = {
  type: 'object',
  properties: { id, name, role: { type: 'string', maxLength: NAME_MAX } },
  required: ['id', 'name'],
  additionalProperties: false,
};

const rating = { type: 'integer', minimum: RISK_MIN, maximum: RISK_MAX };
const risk = {
  type: 'object',
  properties: {
    id,
    nodeId: id,
    title: name,
    probability: rating,
    impact: rating,
    status: { enum: [...RISK_STATUSES] },
    response: { type: 'string', maxLength: NAME_MAX },
    owner: id,
  },
  required: ['id', 'nodeId', 'title', 'probability', 'impact'],
  additionalProperties: false,
};

const project = {
  type: 'object',
  properties: {
    rootId: id,
    hoursPerDay: { type: 'number', exclusiveMinimum: 0, maximum: MAX_HOURS_PER_DAY },
    displayUnit: { enum: [...UNITS] },
    view: { enum: [PLAN, PROG] },
  },
  required: ['rootId', 'hoursPerDay', 'displayUnit'],
  additionalProperties: false,
};

export function wbsSchema(): Record<string, unknown> {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: 'WBS file',
    type: 'object',
    properties: {
      format: { const: FORMAT },
      version: { const: VERSION },
      project: { $ref: '#/$defs/project' },
      nodes: {
        type: 'array',
        minItems: 1,
        items: { oneOf: [{ $ref: '#/$defs/element' }, { $ref: '#/$defs/activity' }] },
      },
      risks: { type: 'array', items: { $ref: '#/$defs/risk' } },
      team: { type: 'array', items: { $ref: '#/$defs/member' } },
    },
    required: ['format', 'version', 'project', 'nodes'],
    additionalProperties: false,
    $defs: { effort, project, element, activity, risk, member },
  };
}
