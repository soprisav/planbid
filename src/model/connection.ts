/**
 * Connections on schematic pages: routing a line between two boxes with right
 * angles. Pure; paths are worked out from where the boxes are every time, so
 * moving a box can never leave a stale line behind.
 *
 * Each connection leaves its "from" box and enters its "to" box through the
 * sides that face each other (right/left when the boxes sit side by side,
 * bottom/top when they're stacked). Several lines on the same side of a box
 * spread out along it, in the order of where they're headed, so they don't cross
 * on the way out.
 */

import { distanceToPolyline, type Point } from '../core/geometry';
import type { Rect } from '../core/shapes';
import { blockRect } from './schematic';
import type { Connection, Id, SchematicBlock } from './types';

type Side = 'left' | 'right' | 'top' | 'bottom';

/** Room the line keeps from a box before it turns, in points. */
const LEAD = 12;

interface Plan {
  c: Connection;
  a: Rect;
  b: Rect;
  aSide: Side;
  bSide: Side;
}

const center = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** Which sides of `a` and `b` face each other. */
function sides(a: Rect, b: Rect, lead: number): [Side, Side] {
  const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
  const gapY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
  const ca = center(a);
  const cb = center(b);
  // Side by side (or overlapping more up-down than sideways): leave sideways.
  if (gapX >= 2 * lead || (gapX >= gapY && gapX > 0)) {
    return cb.x >= ca.x ? ['right', 'left'] : ['left', 'right'];
  }
  if (gapY > 0) return cb.y >= ca.y ? ['bottom', 'top'] : ['top', 'bottom'];
  // Overlapping boxes: just join their nearest left/right sides.
  return cb.x >= ca.x ? ['right', 'left'] : ['left', 'right'];
}

/** Where on `side` of `r` slot `i` of `n` sits. */
function slotPoint(r: Rect, side: Side, i: number, n: number): Point {
  const t = (i + 1) / (n + 1);
  switch (side) {
    case 'left':
      return { x: r.x, y: r.y + r.h * t };
    case 'right':
      return { x: r.x + r.w, y: r.y + r.h * t };
    case 'top':
      return { x: r.x + r.w * t, y: r.y };
    case 'bottom':
      return { x: r.x + r.w * t, y: r.y + r.h };
  }
}

const horizontal = (s: Side) => s === 'left' || s === 'right';

/**
 * The path of every connection whose boxes both exist, by connection id.
 * `blocks` should include every block the connections refer to.
 */
export function routeConnections(
  connections: readonly Connection[],
  blocks: readonly SchematicBlock[],
  scale = 1,
): Map<Id, Point[]> {
  const rects = new Map(blocks.map((b) => [b.id, blockRect(b, scale)]));
  const lead = LEAD * scale;
  const plans: Plan[] = [];
  for (const c of connections) {
    const a = rects.get(c.fromBlockId);
    const b = rects.get(c.toBlockId);
    if (!a || !b || c.fromBlockId === c.toBlockId) continue;
    const [aSide, bSide] = sides(a, b, lead);
    plans.push({ c, a, b, aSide, bSide });
  }

  // Spread the lines on each side of each box, ordered by where their other end is.
  const ends = new Map<string, { plan: Plan; end: 'a' | 'b'; toward: Point }[]>();
  for (const plan of plans) {
    for (const end of ['a', 'b'] as const) {
      const blockId = end === 'a' ? plan.c.fromBlockId : plan.c.toBlockId;
      const side = end === 'a' ? plan.aSide : plan.bSide;
      const key = `${blockId}:${side}`;
      const toward = center(end === 'a' ? plan.b : plan.a);
      ends.set(key, [...(ends.get(key) ?? []), { plan, end, toward }]);
    }
  }
  const at = new Map<string, Point>(); // `${connectionId}:a|b` → point on the box edge
  for (const [key, list] of ends) {
    const side = key.slice(key.lastIndexOf(':') + 1) as Side;
    list.sort((p, q) => (horizontal(side) ? p.toward.y - q.toward.y : p.toward.x - q.toward.x));
    list.forEach(({ plan, end }, i) => {
      const r = end === 'a' ? plan.a : plan.b;
      at.set(`${plan.c.id}:${end}`, slotPoint(r, side, i, list.length));
    });
  }

  const out = new Map<Id, Point[]>();
  for (const plan of plans) {
    const s = at.get(`${plan.c.id}:a`)!;
    const e = at.get(`${plan.c.id}:b`)!;
    out.set(plan.c.id, elbow(s, e, horizontal(plan.aSide), plan.c.offset ?? 0, lead));
  }
  return out;
}

/**
 * A right-angle path from `s` to `e`: out, across, in. `sideways` when it leaves
 * through a left/right side. `offset` moves the middle leg (kept clear of the boxes).
 */
function elbow(s: Point, e: Point, sideways: boolean, offset: number, lead: number): Point[] {
  const same = sideways ? Math.abs(s.y - e.y) < 0.01 : Math.abs(s.x - e.x) < 0.01;
  if (same && !offset) return [s, e];
  if (sideways) {
    const lo = Math.min(s.x, e.x) + lead;
    const hi = Math.max(s.x, e.x) - lead;
    const mid = clampMid((s.x + e.x) / 2 + offset, lo, hi);
    return [s, { x: mid, y: s.y }, { x: mid, y: e.y }, e];
  }
  const lo = Math.min(s.y, e.y) + lead;
  const hi = Math.max(s.y, e.y) - lead;
  const mid = clampMid((s.y + e.y) / 2 + offset, lo, hi);
  return [s, { x: s.x, y: mid }, { x: e.x, y: mid }, e];
}

function clampMid(v: number, lo: number, hi: number): number {
  return lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v));
}

/**
 * Which way a line leaves its box at one end: the unit vector from the end
 * point along the path. `end` 'from' is the start, 'to' the arrow end.
 */
export function endDirection(path: readonly Point[], end: 'from' | 'to'): Point {
  const [p, q] =
    end === 'from' ? [path[0], path[1]] : [path[path.length - 1], path[path.length - 2]];
  const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
  return { x: (q.x - p.x) / len, y: (q.y - p.y) / len };
}

/** Where the label sits: the middle of the middle leg. */
export function connectionLabelPoint(path: readonly Point[]): Point {
  const i = Math.floor((path.length - 1) / 2);
  const a = path[i];
  const b = path[i + 1] ?? a;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** Top-most connection whose line passes within `tolerance` of `p`. */
export function pickConnection(
  connections: readonly Connection[],
  routes: ReadonlyMap<Id, Point[]>,
  p: Point,
  tolerance: number,
): Connection | null {
  for (let i = connections.length - 1; i >= 0; i--) {
    const path = routes.get(connections[i].id);
    if (path && distanceToPolyline(p, path) <= tolerance) return connections[i];
  }
  return null;
}

/**
 * The offset that puts a connection's middle leg through `p` (dragging the
 * line), given its path with no offset. Null for a straight line.
 */
export function offsetThrough(basePath: readonly Point[], p: Point): number | null {
  if (basePath.length < 4) return null;
  const [s, m1] = basePath;
  // Leaving sideways: the middle leg is vertical, so it moves in x.
  return Math.abs(s.y - m1.y) < 0.01 ? p.x - m1.x : p.y - m1.y;
}
