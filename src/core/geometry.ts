/**
 * Basic 2D geometry on sheet-space points.
 *
 * Sheet space = PDF points (1/72 inch), origin at the top-left of the sheet as
 * displayed, y pointing down. See src/model/types.ts.
 */

export interface Point {
  x: number;
  y: number;
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Total length of an open polyline (sum of its segments). */
export function polylineLength(points: readonly Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += distance(points[i - 1], points[i]);
  }
  return total;
}

/** Area of a simple polygon (shoelace formula). Always positive. */
export function polygonArea(points: readonly Point[]): number {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    sum += p.x * q.y - q.x * p.y;
  }
  return Math.abs(sum) / 2;
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/**
 * Snap `p` so the segment origin→p lies on the nearest multiple of `stepDeg`
 * (default 45°), keeping the segment's length. Used for Shift-constrained drawing.
 */
export function snapAngle(origin: Point, p: Point, stepDeg = 45): Point {
  const len = distance(origin, p);
  if (len === 0) return { ...p };
  const step = (stepDeg * Math.PI) / 180;
  const angle = Math.atan2(p.y - origin.y, p.x - origin.x);
  const snapped = Math.round(angle / step) * step;
  return {
    x: origin.x + len * Math.cos(snapped),
    y: origin.y + len * Math.sin(snapped),
  };
}
