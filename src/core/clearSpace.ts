/**
 * Clear-space check: which device labels (attribute letters, tags) sit on top
 * of the plan's own text (dimensions, room names, wall tags). A label that
 * covers plan text hides it, even with the white backing behind the label.
 *
 * Labels are upright boxes. Plan text can be at any angle, so each piece of
 * plan text is a four-corner box and the test is a separating-axis check.
 * Pure: no DOM, no PDF.js.
 */

import type { Point } from './geometry';
import type { Rect } from './shapes';

/** A piece of the plan's own text: what it says and its four corners on the sheet. */
export interface PlanText {
  str: string;
  /** Corners in order around the box (sheet space, y down). */
  quad: readonly [Point, Point, Point, Point];
}

/** A device label to check, with the box it covers (its white backing). */
export interface LabelBox {
  deviceId: string;
  text: string;
  box: Rect;
}

export interface Clash {
  deviceId: string;
  /** The device's labels that cover plan text, in label order. */
  labels: string[];
  /** The plan text they cover, in sheet order, each once. */
  covered: string[];
}

/**
 * The box a line of PDF text covers. `m` is its text matrix already mapped into
 * sheet space (PDF.js `Util.transform(viewport.transform, item.transform)`:
 * baseline direction × size, up direction × size, baseline start); `width` is
 * its advance width in points (PDF.js `item.width` at viewport scale 1).
 * Covers from a little below the baseline (descenders) to the cap height.
 */
export function planTextQuad(m: readonly number[], width: number): [Point, Point, Point, Point] {
  const [a, b, c, d, e, f] = m;
  const along = Math.hypot(a, b) || 1;
  const ux = a / along; // unit vector along the baseline
  const uy = b / along;
  // The second column is the text's "up" × size, already in sheet space
  // (upright text: c = 0, d = -size, pointing up the page).
  const vx = c;
  const vy = d;
  const below = 0.2;
  const above = 0.72;
  const corner = (s: number, t: number): Point => ({
    x: e + ux * s + vx * t,
    y: f + uy * s + vy * t,
  });
  return [corner(0, -below), corner(width, -below), corner(width, above), corner(0, above)];
}

/** Do an upright box and a four-corner box overlap by more than `tolerance` points? */
export function quadOverlapsRect(quad: readonly Point[], r: Rect, tolerance = 0): boolean {
  const rect: Point[] = [
    { x: r.x, y: r.y },
    { x: r.x + r.w, y: r.y },
    { x: r.x + r.w, y: r.y + r.h },
    { x: r.x, y: r.y + r.h },
  ];
  // Axes: the box's two, and the quad's two edge normals.
  const axes: Point[] = [
    { x: 1, y: 0 },
    { x: 0, y: 1 },
  ];
  for (let i = 0; i < 2; i++) {
    const p = quad[i];
    const q = quad[i + 1];
    const len = Math.hypot(q.x - p.x, q.y - p.y);
    if (len > 0) axes.push({ x: -(q.y - p.y) / len, y: (q.x - p.x) / len });
  }
  for (const ax of axes) {
    const [a0, a1] = project(quad, ax);
    const [b0, b1] = project(rect, ax);
    // Separated (or only touching within the tolerance) on this axis: no overlap.
    if (Math.min(a1, b1) - Math.max(a0, b0) <= tolerance) return false;
  }
  return true;
}

function project(pts: readonly Point[], ax: Point): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of pts) {
    const v = p.x * ax.x + p.y * ax.y;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return [lo, hi];
}

const CELL = 72; // spatial grid cell, points (1 inch of paper)

/**
 * Every device whose labels cover plan text. Overlaps shallower than
 * `tolerance` points (a hairline brush) are ignored. Plan text is bucketed
 * into a coarse grid first, so a big sheet with thousands of text pieces and
 * hundreds of devices stays quick.
 */
export function findClashes(
  labels: readonly LabelBox[],
  text: readonly PlanText[],
  tolerance = 0.5,
): Clash[] {
  const grid = new Map<string, number[]>();
  const bounds = text.map((t) => {
    const xs = t.quad.map((p) => p.x);
    const ys = t.quad.map((p) => p.y);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  });
  bounds.forEach((b, i) => {
    for (let cx = Math.floor(b.x0 / CELL); cx <= Math.floor(b.x1 / CELL); cx++)
      for (let cy = Math.floor(b.y0 / CELL); cy <= Math.floor(b.y1 / CELL); cy++) {
        const key = `${cx},${cy}`;
        const cell = grid.get(key);
        if (cell) cell.push(i);
        else grid.set(key, [i]);
      }
  });

  const byDevice = new Map<string, { labels: string[]; hits: Set<number> }>();
  for (const l of labels) {
    const b = l.box;
    const seen = new Set<number>();
    const hits: number[] = [];
    for (let cx = Math.floor(b.x / CELL); cx <= Math.floor((b.x + b.w) / CELL); cx++)
      for (let cy = Math.floor(b.y / CELL); cy <= Math.floor((b.y + b.h) / CELL); cy++)
        for (const i of grid.get(`${cx},${cy}`) ?? []) {
          if (seen.has(i)) continue;
          seen.add(i);
          if (quadOverlapsRect(text[i].quad, b, tolerance)) hits.push(i);
        }
    if (!hits.length) continue;
    const entry = byDevice.get(l.deviceId) ?? { labels: [], hits: new Set<number>() };
    entry.labels.push(l.text);
    for (const i of hits) entry.hits.add(i);
    byDevice.set(l.deviceId, entry);
  }

  return [...byDevice.entries()].map(([deviceId, e]) => ({
    deviceId,
    labels: e.labels,
    covered: [...new Set([...e.hits].sort((a, b) => a - b).map((i) => text[i].str.trim()))],
  }));
}
