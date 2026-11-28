// The shape that shows where a dragged node would land (drop.ts decides where).
import { el } from '../svg-dom.js';
import type { DropTarget } from './drop.js';

// the drop indicator of a drag target: a box around the package, or a bar beside / above / below a node
export function indicatorShape(target: DropTarget): SVGRectElement {
  const i = target.indicator;
  const cls = `drop-ind ${target.ok ? 'ok' : 'bad'}`;
  if (i.type === 'box') {
    return el('rect', { class: cls, x: i.x - 3, y: i.y - 3, width: i.w + 6, height: i.h + 6, rx: 8 });
  }
  if (i.type === 'vbar') {
    return el('rect', { class: `${cls} bar`, x: i.x - 2, y: i.y, width: 4, height: i.h, rx: 2 });
  }
  return el('rect', { class: `${cls} bar`, x: i.x, y: i.y - 2, width: i.w, height: 4, rx: 2 });
}
