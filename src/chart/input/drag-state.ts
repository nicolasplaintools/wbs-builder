// A node drag in progress, from pointer down to drop.
import type { DropTarget } from './drop.js';

export interface DragState {
  id: string; pointerId: string | number; x0: number; y0: number; touch: boolean; active: boolean;
  pos: [number, number]; timer?: ReturnType<typeof setTimeout>; target?: DropTarget | null; raf?: number;
}
