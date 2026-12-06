// Colours, sizes and text escaping shared by the print drawing code. Black on white, explicit attributes (svg2pdf does
// not resolve CSS variables).
export const FONT = 'PlexCond';
export const INK = '#000';
export const MUTED = '#444';
export const EDGE = '#555';
export const SOFT = '#999';
export const LINE_HEIGHT = 17;
export const SMALL_CHAR = 6.4;
// the status badge sits inside the top-left corner of a box, centred at (BADGE, BADGE)
export const BADGE = 5.5;
// the risk badge sits inside the top-right corner: a circle of RISK_R, with the effort text moved RISK_SHIFT left
export const RISK_R = 7;
export const RISK_SHIFT = 13;

export const esc = (s: unknown): string => String(s).replace(/[&<>"]/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]);
export const num = (v: number): number => Math.round(v * 100) / 100;
