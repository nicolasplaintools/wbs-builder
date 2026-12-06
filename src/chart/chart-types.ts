// Option and preview shapes of the chart (see chart.ts).
import type { DropTarget } from './input/drop.js';
import type { Viewport } from './viewport.js';

export interface ChartOptions {
  measureText?: (s: string) => number;
  onSelect?: (id: string | null) => void;
  onToggleCollapse?: (id: string) => void;
  onViewport?: (vp: Viewport) => void;
  onActivate?: (id: string) => void;
  onRiskClick?: (nodeId: string) => void; // the risk badge of a node was clicked
  onDrop?: (id: string, target: DropTarget) => void;
  onRefused?: (reason: string) => void;
}
export interface Preview {
  tiles: { x: number; y: number; w: number; h: number; label: string }[];
  dx: number;
  dy: number;
}
