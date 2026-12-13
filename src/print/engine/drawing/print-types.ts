// The shapes the print model is made of.
import type { Edge, LayoutResult, Placed } from '../../../layout/layout.js';
import type { Progress } from '../../../model/calc/progress.js';
import type { View, WbsNode } from '../../../model/tree.js';

// what each print option puts on the page
export type ContentKind = 'full' | 'effort' | 'names';
export interface ContentMode { label: string; activities: boolean; totals: boolean }
export interface PrintText {
  x: number;
  y: number;
  size: number;
  fill: string;
  str: string;
  anchor: 'start' | 'middle' | 'end';
}
export interface PrintNode {
  p: Placed; n: WbsNode; isAct: boolean; code: string; lines: string[]; total: string; incomplete: boolean;
  progress?: Progress | undefined;
  over?: string; // "+2", "−1" or "+2 −1" when effort goes beyond or stays below the plan
  risk?: number | undefined; // the highest open risk score of the node and what is below it (risks printed)
  responsible?: string | undefined; // the member's name as printed (cut to fit) in the strip at the bottom
  parts?: { shapes: string; texts: PrintText[] };
}
export interface PrintModel {
  content: ContentKind; view: View; mode: ContentMode; result: LayoutResult; nodes: PrintNode[]; edges: Edge[];
  bounds: { width: number; height: number }; rootId: string;
}
export interface Rect { x: number; y: number; w: number; h: number }
