// The native file format: {"format":"wbs","version":1,"project":{...settings},"nodes":[...],"risks":[...],"team":[...]}
import type { Member, Risk, View, WbsNode } from '../../model/tree.js';

export interface WbsFile {
  format: string;
  version: number;
  project: { rootId: string; hoursPerDay: number; displayUnit: string; view?: View };
  nodes: WbsNode[];
  risks?: Risk[]; // the risk register; left out when empty
  team?: Member[]; // the project team; left out when empty
}

export const FORMAT = 'wbs';
export const VERSION = 1; // frozen: see "File format" in docs/SPEC.md
