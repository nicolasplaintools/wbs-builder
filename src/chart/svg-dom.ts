// Small DOM and SVG helpers of the chart: element builders and the label text measurer.
const NS = 'http://www.w3.org/2000/svg';

export function el<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, string | number> = {},
  text?: string,
): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) {
    e.setAttribute(k, String(v));
  }
  if (text !== undefined) {
    e.textContent = text;
  }
  return e;
}

// canvas-based width of a string in the node label font
export function createMeasurer(font = '13px "IBM Plex Sans Condensed", sans-serif'): (s: string) => number {
  const ctx = document.createElement('canvas').getContext('2d')!;
  return (str: string) => {
    ctx.font = font; // set each time so a font that finishes loading later is picked up
    return ctx.measureText(str).width;
  };
}

export function div(cls: string): HTMLDivElement {
  const d = document.createElement('div');
  d.className = cls;
  d.hidden = true;
  return d;
}
