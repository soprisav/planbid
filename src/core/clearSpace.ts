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
  /** An attribute letter (M/T/X/T2) or the device tag. */
  kind: 'letter' | 'tag';
  text: string;
  box: Rect;
}

/** A device's symbol: a tile (square) or a round line symbol inscribed in `box`. */
export interface SymbolBody {
  deviceId: string;
  box: Rect;
  round: boolean;
}

/** One part of a device: a label or its symbol. */
export type DevicePart = { kind: 'letter' | 'tag'; text: string } | { kind: 'symbol' };

/** This device's part runs into another device's part. */
export interface DeviceOverlap {
  otherId: string;
  mine: DevicePart;
  theirs: DevicePart;
}

export interface Clash {
  deviceId: string;
  /** The device's labels that cover plan text, in label order. */
  labels: string[];
  /** The plan text they cover, in sheet order, each once. */
  covered: string[];
  /**
   * Labels sitting on plan text that says the same thing (an X letter "110B"
   * on the window tag "110B"): likely a repeat that can be cleared.
   */
  repeats: string[];
  /** Other devices this one runs into (each pair is listed once). */
  overlaps: DeviceOverlap[];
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

/** A coarse grid of boxes, so each lookup only tests nearby items. */
class GridIndex {
  private cells = new Map<string, number[]>();
  add(i: number, x0: number, y0: number, x1: number, y1: number): void {
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++)
      for (let cy = Math.floor(y0 / CELL); cy <= Math.floor(y1 / CELL); cy++) {
        const key = `${cx},${cy}`;
        const cell = this.cells.get(key);
        if (cell) cell.push(i);
        else this.cells.set(key, [i]);
      }
  }
  addRect(i: number, r: Rect): void {
    this.add(i, r.x, r.y, r.x + r.w, r.y + r.h);
  }
  /** Items whose cells touch `r`, each once, in ascending order. */
  near(r: Rect): number[] {
    const out = new Set<number>();
    for (let cx = Math.floor(r.x / CELL); cx <= Math.floor((r.x + r.w) / CELL); cx++)
      for (let cy = Math.floor(r.y / CELL); cy <= Math.floor((r.y + r.h) / CELL); cy++)
        for (const i of this.cells.get(`${cx},${cy}`) ?? []) out.add(i);
    return [...out].sort((a, b) => a - b);
  }
}

/** Do two upright boxes overlap by more than `tolerance` on both axes? */
export function rectsOverlap(a: Rect, b: Rect, tolerance = 0): boolean {
  return (
    Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > tolerance &&
    Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > tolerance
  );
}

/** Does a symbol (square tile, or round symbol) overlap an upright box? */
export function bodyOverlapsRect(body: SymbolBody, r: Rect, tolerance = 0): boolean {
  if (!body.round) return rectsOverlap(body.box, r, tolerance);
  const radius = Math.min(body.box.w, body.box.h) / 2;
  const cx = body.box.x + body.box.w / 2;
  const cy = body.box.y + body.box.h / 2;
  // Distance from the circle's center to the nearest point of the box.
  const dx = Math.max(r.x - cx, 0, cx - (r.x + r.w));
  const dy = Math.max(r.y - cy, 0, cy - (r.y + r.h));
  return Math.hypot(dx, dy) < radius - tolerance;
}

function bodiesOverlap(a: SymbolBody, b: SymbolBody, tolerance: number): boolean {
  if (a.round && b.round) {
    const ra = a.box.w / 2;
    const rb = b.box.w / 2;
    const d = Math.hypot(a.box.x + ra - (b.box.x + rb), a.box.y + ra - (b.box.y + rb));
    return d < ra + rb - tolerance;
  }
  return a.round ? bodyOverlapsRect(a, b.box, tolerance) : bodyOverlapsRect(b, a.box, tolerance);
}

/** Same words, ignoring case and spacing ("110B" = "110 b"). */
const sameText = (a: string, b: string) =>
  a.replace(/\s+/g, '').toUpperCase() === b.replace(/\s+/g, '').toUpperCase();

/**
 * Every device whose labels cover plan text or run into another device: a
 * label on another label, a label under another symbol, or two symbols on top
 * of each other. Overlaps shallower than `tolerance` points (a hairline
 * brush) are ignored. Everything is bucketed into a coarse grid first, so a
 * big sheet with thousands of text pieces and hundreds of devices stays quick.
 */
export function findClashes(
  labels: readonly LabelBox[],
  text: readonly PlanText[],
  bodies: readonly SymbolBody[] = [],
  tolerance = 0.5,
): Clash[] {
  const textIndex = new GridIndex();
  text.forEach((t, i) => {
    const xs = t.quad.map((p) => p.x);
    const ys = t.quad.map((p) => p.y);
    textIndex.add(i, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
  });
  const labelIndex = new GridIndex();
  labels.forEach((l, i) => labelIndex.addRect(i, l.box));
  const bodyIndex = new GridIndex();
  bodies.forEach((b, i) => bodyIndex.addRect(i, b.box));

  const byDevice = new Map<string, Clash & { hits: Set<number> }>();
  const entry = (deviceId: string) => {
    let e = byDevice.get(deviceId);
    if (!e) {
      e = { deviceId, labels: [], covered: [], repeats: [], overlaps: [], hits: new Set() };
      byDevice.set(deviceId, e);
    }
    return e;
  };
  const part = (l: LabelBox): DevicePart => ({ kind: l.kind, text: l.text });

  labels.forEach((l, li) => {
    // Plan text under the label.
    let coversOther = false;
    for (const i of textIndex.near(l.box)) {
      if (!quadOverlapsRect(text[i].quad, l.box, tolerance)) continue;
      const e = entry(l.deviceId);
      if (sameText(text[i].str, l.text)) {
        if (!e.repeats.includes(l.text)) e.repeats.push(l.text);
      } else {
        e.hits.add(i);
        coversOther = true;
      }
    }
    if (coversOther) entry(l.deviceId).labels.push(l.text);
    // Another device's label (each pair once, listed on the first).
    for (const j of labelIndex.near(l.box)) {
      const o = labels[j];
      if (j <= li || o.deviceId === l.deviceId) continue;
      if (rectsOverlap(l.box, o.box, tolerance))
        entry(l.deviceId).overlaps.push({ otherId: o.deviceId, mine: part(l), theirs: part(o) });
    }
    // Another device's symbol, hiding this label.
    for (const j of bodyIndex.near(l.box)) {
      const b = bodies[j];
      if (b.deviceId === l.deviceId) continue;
      if (bodyOverlapsRect(b, l.box, tolerance))
        entry(l.deviceId).overlaps.push({
          otherId: b.deviceId,
          mine: part(l),
          theirs: { kind: 'symbol' },
        });
    }
  });

  // Symbols on top of each other (each pair once, listed on the first).
  bodies.forEach((b, bi) => {
    for (const j of bodyIndex.near(b.box)) {
      const o = bodies[j];
      if (j <= bi || o.deviceId === b.deviceId) continue;
      if (bodiesOverlap(b, o, tolerance))
        entry(b.deviceId).overlaps.push({
          otherId: o.deviceId,
          mine: { kind: 'symbol' },
          theirs: { kind: 'symbol' },
        });
    }
  });

  return [...byDevice.values()].map(({ hits, ...c }) => ({
    ...c,
    covered: [...new Set([...hits].sort((a, b) => a - b).map((i) => text[i].str.trim()))],
  }));
}
