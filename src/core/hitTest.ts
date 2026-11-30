/**
 * "What did the user click on?" for measurements. Pure math in sheet space;
 * the caller converts its screen-pixel tolerance to sheet points (px / zoom).
 */

import { distance, distanceToSegment, pointInPolygon, type Point } from './geometry';

export interface HitShape {
  id: string;
  kind: 'length' | 'polyline' | 'area';
  points: readonly Point[];
}

export type Hit = { id: string; part: 'handle'; index: number } | { id: string; part: 'body' };

/** Index of the vertex within `tolerance` of `p` (closest wins), or -1. */
export function hitHandle(points: readonly Point[], p: Point, tolerance: number): number {
  let best = -1;
  let bestD = tolerance;
  points.forEach((q, i) => {
    const d = distance(p, q);
    if (d <= bestD) {
      best = i;
      bestD = d;
    }
  });
  return best;
}

/** Whether `p` touches the shape's lines (or, for areas, its inside). */
export function hitBody(shape: HitShape, p: Point, tolerance: number): boolean {
  const pts = shape.points;
  const closed = shape.kind === 'area';
  const n = pts.length;
  for (let i = 1; i < n + (closed ? 1 : 0); i++) {
    if (distanceToSegment(p, pts[i - 1], pts[i % n]) <= tolerance) return true;
  }
  return closed && n >= 3 && pointInPolygon(p, pts);
}

/**
 * Top-most shape under `p`. Later shapes are drawn on top, so they win.
 * Handles beat bodies, so a vertex shared by two shapes stays grabbable.
 */
export function pickShape(shapes: readonly HitShape[], p: Point, tolerance: number): Hit | null {
  for (let i = shapes.length - 1; i >= 0; i--) {
    const index = hitHandle(shapes[i].points, p, tolerance);
    if (index >= 0) return { id: shapes[i].id, part: 'handle', index };
  }
  // Lines first, then area interiors, so a line inside a room is still pickable.
  for (let i = shapes.length - 1; i >= 0; i--) {
    if (hitBody({ ...shapes[i], kind: 'length' }, p, tolerance))
      return { id: shapes[i].id, part: 'body' };
  }
  for (let i = shapes.length - 1; i >= 0; i--) {
    if (hitBody(shapes[i], p, tolerance)) return { id: shapes[i].id, part: 'body' };
  }
  return null;
}
