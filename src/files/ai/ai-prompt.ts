// The prompt fragment that tells any AI tool how to write a WBS file this app can open. The constants come from the
// code; the example is a real file that the tests load.
import { NAME_MAX, UNITS } from '../../model/tree.js';
import { ACT, ELEM, PD, PH } from '../../model/vocab.js';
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
    { id: 'n4', type: ACT, name: 'Design home page', effort: { value: 3, unit: PD } },
    { id: 'n5', type: ACT, name: 'Design style guide', effort: { value: 12, unit: PH } },
  ],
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
- Do not add "actual", "remaining" or "view" unless progress is being reported.`;

export function aiPrompt(): string {
  return `Generate a work breakdown structure (WBS) as a JSON file for the WBS builder.

Output only the JSON document: no markdown fence, no comments, no text before or after it.

Format: {"format": "${FORMAT}", "version": ${VERSION}, "project": {"rootId", "hoursPerDay", "displayUnit"},
"nodes": [...]}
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
