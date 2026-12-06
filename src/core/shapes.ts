/**
 * Geometry for markup shapes: rectangles, revision clouds, text boxes.
 * Pure math in sheet space (PDF points, y down). No React, no DOM.
 */

import type { Point } from './geometry';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The rectangle spanned by two opposite corners (always positive width/height). */
export function rectFromCorners(a: Point, b: Point): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  };
}

/**
 * Move `b` so that a–b spans a square (Shift while drawing a box), keeping
 * the direction the user dragged in. The longer side wins.
 */
export function squareCorner(a: Point, b: Point): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const side = Math.max(Math.abs(dx), Math.abs(dy));
  return { x: a.x + (dx < 0 ? -side : side), y: a.y + (dy < 0 ? -side : side) };
}

/** Corners clockwise from the top-left: top-left, top-right, bottom-right, bottom-left. */
export function rectCorners(r: Rect): [Point, Point, Point, Point] {
  return [
    { x: r.x, y: r.y },
    { x: r.x + r.w, y: r.y },
    { x: r.x + r.w, y: r.y + r.h },
    { x: r.x, y: r.y + r.h },
  ];
}

export function pointInRect(p: Point, r: Rect, margin = 0): boolean {
  return (
    p.x >= r.x - margin &&
    p.x <= r.x + r.w + margin &&
    p.y >= r.y - margin &&
    p.y <= r.y + r.h + margin
  );
}

/** Shortest distance from `p` to the rectangle's outline (0 on the edge). */
export function distanceToRectEdge(p: Point, r: Rect): number {
  const inside = pointInRect(p, r);
  if (inside) {
    return Math.min(p.x - r.x, r.x + r.w - p.x, p.y - r.y, r.y + r.h - p.y);
  }
  const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.w));
  const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.h));
  return Math.hypot(dx, dy);
}

/** Nominal size of one cloud bump, in points, for a given line weight. */
export function cloudArcSize(strokeWidth: number): number {
  return 10 + strokeWidth * 4;
}

/**
 * SVG path data for a revision cloud around `r`: half-circle bumps along each
 * edge, bulging outward. Each edge gets a whole number of equal bumps, as close
 * to `arc` points long as possible, so the corners always line up.
 */
export function cloudPath(r: Rect, arc: number): string {
  return cloudPolygonPath(rectCorners(r), arc);
}

/**
 * The same bumps around any closed polygon, clicked in either direction: they always bulge
 * outward. Each edge gets a whole number of equal bumps, so every corner lines up.
 */
export function cloudPolygonPath(points: readonly Point[], arc: number): string {
  const n = points.length;
  if (n < 2) return '';
  // Shoelace sum: positive means clockwise on a y-down screen, where sweep-flag 1 bulges out.
  let twiceArea = 0;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    twiceArea += a.x * b.y - b.x * a.y;
  }
  const sweep = twiceArea >= 0 ? 1 : 0;
  let d = `M ${fmt(points[0].x)} ${fmt(points[0].y)}`;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len === 0) continue;
    const bumps = Math.max(1, Math.round(len / arc));
    const radius = len / bumps / 2;
    for (let j = 1; j <= bumps; j++) {
      const t = j / bumps;
      d += ` A ${fmt(radius)} ${fmt(radius)} 0 0 ${sweep} ${fmt(a.x + (b.x - a.x) * t)} ${fmt(a.y + (b.y - a.y) * t)}`;
    }
  }
  return `${d} Z`;
}

function fmt(n: number): string {
  return String(Math.round(n * 1000) / 1000);
}

/** Line height used for text markups, as a multiple of the font size. */
export const TEXT_LINE_HEIGHT = 1.2;

/**
 * Approximate box a block of text occupies, with its top-left at `at`.
 * Close enough for clicking and selection outlines; not used for layout.
 */
export function textBounds(at: Point, text: string, fontSize: number): Rect {
  const lines = text.split('\n');
  const longest = Math.max(1, ...lines.map((l) => l.length));
  return {
    x: at.x,
    y: at.y,
    w: longest * fontSize * 0.6,
    h: lines.length * fontSize * TEXT_LINE_HEIGHT,
  };
}
