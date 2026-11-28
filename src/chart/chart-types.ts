// Option, preview and drag-state shapes of the chart (see chart.ts).
import type { DropTarget } from './drop.js';
import type { Viewport } from './viewport.js';

export interface ChartOptions {
  measureText?: (s: string) => number;
  onSelect?: (id: string | null) => void;
  onToggleCollapse?: (id: string) => void;
  onViewport?: (vp: Viewport) => void;
  onActivate?: (id: string) => void;
  onDrop?: (id: string, target: DropTarget) => void;
  onRefused?: (reason: string) => void;
}
export interface Preview {
  tiles: { x: number; y: number; w: number; h: number; label: string }[];
  dx: number;
  dy: number;
}
export interface DragState {
  id: string; pointerId: string | number; x0: number; y0: number; touch: boolean; active: boolean;
  pos: [number, number]; timer?: ReturnType<typeof setTimeout>; target?: DropTarget | null; raf?: number;
}
