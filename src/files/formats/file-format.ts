// The native file format: {"format":"wbs","version":1,"project":{...settings},"nodes":[...]}
import type { View, WbsNode } from '../../model/tree.js';

export interface WbsFile {
  format: string;
  version: number;
  project: { rootId: string; hoursPerDay: number; displayUnit: string; view?: View };
  nodes: WbsNode[];
}

export const FORMAT = 'wbs';
export const VERSION = 1;
