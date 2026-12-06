// What the chart lets its input classes read and change.
import type { Tree } from '../../model/tree.js';
import type { LayoutResult } from '../../layout/layout.js';
import type { Viewport } from '../viewport.js';
import type { DropTarget } from './drop.js';

export interface InputHost {
  svg: SVGElement;
  ghost: HTMLElement;
  tip: HTMLElement;
  indicatorLayer: SVGElement;
  tree: () => Tree | null;
  result: () => LayoutResult | null;
  viewport: () => Viewport;
  applyViewport: (vp: Viewport) => void;
  markTouched: () => void;
  size: () => { w: number; h: number };
  selected: () => string | null;
  select: (id: string | null, o?: { scrollIntoView?: boolean }) => void;
  setDragId: (id: string | null) => void;
  refresh: () => void;
  notify: () => void;
  onToggleCollapse: ((id: string) => void) | undefined;
  onActivate: ((id: string) => void) | undefined;
  onRiskClick: ((id: string) => void) | undefined;
  onDrop: ((id: string, target: DropTarget) => void) | undefined;
  onRefused: ((reason: string) => void) | undefined;
}
