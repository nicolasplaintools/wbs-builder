// Zoom / pan math. A viewport is { scale, tx, ty }: screen = world * scale + (tx, ty).
export interface Viewport { scale: number; tx: number; ty: number }
export interface Size { w: number; h: number }

export const MIN_SCALE = 0.1;
export const MAX_SCALE = 4;

// the factors of one zoom step in and out (the keys and the toolbar buttons)
export const ZOOM_IN = 1.25;
export const ZOOM_OUT = 0.8;

const PERCENT = 100;
export const scalePercent = (s: number): number => Math.round(s * PERCENT);

export const clampScale = (s: number): number => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));

export const panBy = (vp: Viewport, dx: number, dy: number): Viewport => ({ ...vp, tx: vp.tx + dx, ty: vp.ty + dy });

// zoom by `factor`, keeping the world point under screen position (px, py) fixed
export function zoomAt(vp: Viewport, factor: number, px: number, py: number): Viewport {
  const scale = clampScale(vp.scale * factor);
  const k = scale / vp.scale;
  return { scale, tx: px - (px - vp.tx) * k, ty: py - (py - vp.ty) * k };
}

// scale `bounds` ({width,height}) to `size` ({w,h}), centred horizontally and aligned to the top; never zoom in beyond
// 100%
export function fit(bounds: { width: number; height: number }, size: Size, margin = 40): Viewport {
  const sx = (size.w - 2 * margin) / Math.max(bounds.width, 1);
  const sy = (size.h - 2 * margin) / Math.max(bounds.height, 1);
  const scale = clampScale(Math.min(sx, sy, 1));
  return { scale, tx: (size.w - bounds.width * scale) / 2, ty: margin };
}

// pan the minimum amount so world rect {x,y,w,h} is fully on screen (with margin); unchanged if already visible
export function reveal(vp: Viewport, rect: { x: number; y: number; w: number; h: number }, size: Size,
  margin = 40): Viewport {
  const l = rect.x * vp.scale + vp.tx;
  const t = rect.y * vp.scale + vp.ty;
  const r = l + rect.w * vp.scale;
  const b = t + rect.h * vp.scale;
  let dx = 0;
  let dy = 0;
  if (l < margin) {
    dx = margin - l;
  }
  else if (r > size.w - margin) {
    dx = size.w - margin - r;
  }
  if (t < margin) {
    dy = margin - t;
  }
  else if (b > size.h - margin) {
    dy = size.h - margin - b;
  }
  return dx || dy ? panBy(vp, dx, dy) : vp;
}

// centre and spread of the touch points of a pan / pinch gesture
export function gestureOf(pts: [number, number][]): { mx: number; my: number; d: number } {
  const mx = pts.reduce((s, q) => s + q[0], 0) / pts.length;
  const my = pts.reduce((s, q) => s + q[1], 0) / pts.length;
  const d = pts.length > 1 ? Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]) : 0;
  return { mx, my, d };
}
