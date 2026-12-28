// The prompt fragment that tells any AI tool how to write a WBS file this app can open. The constants come from the
// code; the example is a real file that the tests load.
import { RISK_MAX, RISK_MIN, RISK_STATUSES } from '../../model/risks.js';
import { NAME_MAX, UNITS } from '../../model/tree.js';
import { ACT, ELEM, OPEN, PD, PH } from '../../model/vocab.js';
import { FORMAT, VERSION, type WbsFile } from '../formats/file-format.js';
import { wbsSchema } from './file-schema.js';

export const EXAMPLE: WbsFile = {
  format: FORMAT,
  version: VERSION,
  project: { rootId: 'n1', hoursPerDay: 8, displayUnit: PD },
  nodes: [
    { id: 'n1', type: ELEM, name: 'Website', children: ['n2', 'n3'], collapsed: false, roughEffort: null },
    { id: 'n2', type: ELEM, name: 'Design', children: ['n4', 'n5'], collapsed: false, roughEffort: null },
    { id: 'n3', type: ELEM, name: 'Build', children: [], collapsed: false,
      roughEffort: { value: 20, unit: PD } },
    { id: 'n4', type: ACT, name: 'Design home page', effort: { value: 3, unit: PD }, responsible: 'm1' },
    { id: 'n5', type: ACT, name: 'Design style guide', effort: { value: 12, unit: PH } },
  ],
  risks: [
    { id: 'r1', nodeId: 'n3', title: 'Third-party API changes', probability: 3, impact: 4, status: OPEN,
      response: 'Pin the API version', owner: 'm1' },
  ],
  team: [{ id: 'm1', name: 'Dana Rossi', role: 'Designer' }],
};

const STRUCTURE_RULES = `- "nodes" is a flat list. "project.rootId" is the id of the single root package.
  Every other node must be reachable from the root through "children", exactly once.
  Ids are unique, non-empty strings (use n1, n2, ...).
- A package (type "${ELEM}") lists its child ids in "children" (empty for a leaf package). A package holds either only
  packages or only activities, never both. The root holds packages only, never activities.
- An activity (type "${ACT}") is a leaf: it has no "children" and carries "effort".
- "roughEffort" is allowed only on a package with no children (a planning package) that is not the root; otherwise null.
- An effort is {"value": <number >= 0>, "unit": "${UNITS.join('" or "')}"} (${PH} = person-hours, ${PD} = person-days),
  or null when not estimated.
- Names are one line, at most ${NAME_MAX} characters.
- "risks" is optional: leave it out unless risks are asked for. A risk belongs to one node ("nodeId", any node of
  the file) and has "id" (unique), "title", "probability" and "impact" (whole numbers ${RISK_MIN} to ${RISK_MAX}),
  and optionally "status" (${RISK_STATUSES.map((s) => `"${s}"`).join(', ')}; default "${OPEN}"), "response" (what is
  done about it) and "owner" (a team member id). Its score is probability x impact.
- "team" is optional: leave it out unless people are given. It lists members {"id" (unique), "name", optional "role"}.
  A node may name one as "responsible" (a member id), at most one per node; a risk may name one as "owner". Both must
  be ids of members listed in "team".
- Do not add "actual", "remaining" or "view" unless progress is being reported.`;

export function aiPrompt(): string {
  return `Generate a work breakdown structure (WBS) as a JSON file for the WBS builder.

Output only the JSON document: no markdown fence, no comments, no text before or after it.
Write the names, risk titles and responses in the language of the project description you are given.

Format: {"format": "${FORMAT}", "version": ${VERSION}, "project": {"rootId", "hoursPerDay", "displayUnit"},
"nodes": [...], "risks": [...], "team": [...]}
"hoursPerDay" is the length of a person-day in hours (usually 8); "displayUnit" is "${PH}" or "${PD}".

Rules:
${STRUCTURE_RULES}

Example:
${JSON.stringify(EXAMPLE, null, 2)}

JSON Schema of the file (the rules above are not all expressible in it, so follow both):
${JSON.stringify(wbsSchema(), null, 2)}
`;
}

export const schemaText = (): string => JSON.stringify(wbsSchema(), null, 2);
