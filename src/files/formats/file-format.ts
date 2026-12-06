// The native file format: {"format":"wbs","version":2,"project":{...settings},"nodes":[...],"risks":[...]}
import type { Risk, View, WbsNode } from '../../model/tree.js';

export interface WbsFile {
  format: string;
  version: number;
  project: { rootId: string; hoursPerDay: number; displayUnit: string; view?: View };
  nodes: WbsNode[];
  risks?: Risk[]; // the risk register; left out when empty
}

export const FORMAT = 'wbs';
export const VERSION = 2;
