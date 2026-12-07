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
  /** More things a line can end at, by id (the off-page flags). */
  extra: ReadonlyMap<Id, Rect> = new Map(),
): Map<Id, Point[]> {
  const rects = new Map(blocks.map((b) => [b.id, blockRect(b, scale)]));
  for (const [id, r] of extra) rects.set(id, r);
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
  const all = [...rects.values()];
  const detours: { plan: Plan; s: Point; e: Point }[] = [];
  for (const plan of plans) {
    const s = at.get(`${plan.c.id}:a`)!;
    const e = at.get(`${plan.c.id}:b`)!;
    const simple = elbow(s, e, horizontal(plan.aSide), plan.c.offset ?? 0, lead);
    out.set(plan.c.id, simple);
    // The plain right-angle line, unless a box (other than its own two) is in the way.
    const blocked = all.some(
      (r) => r !== plan.a && r !== plan.b && pathHits(simple, grow(r, lead * 0.25)),
    );
    if (blocked) detours.push({ plan, s, e });
  }
  if (detours.length) {
    // One map of the channels between boxes, shared by every line that needs a way round.
    const stubs = detours.flatMap(({ plan, s, e }) => [
      stub(s, plan.aSide, lead),
      stub(e, plan.bSide, lead),
    ]);
    const grid = new ChannelGrid(all, lead * 0.5, stubs);
    for (const { plan, s, e } of detours) {
      const path = grid.route(s, plan.aSide, e, plan.bSide, lead);
      if (path) out.set(plan.c.id, path);
    }
  }
  spreadSharedLegs(out, lead);
  return out;
}

/**
 * Lines that run along the same gap side by side would draw on top of each
 * other: give each its own lane, a few points apart, centered on the gap.
 * Only legs between two turns move (the first and last legs meet the boxes,
 * whose sides already spread their lines). Lanes go in nesting order: a line
 * that turns away sooner sits on the side it turns toward, so lines don't cross.
 */
export function spreadSharedLegs(paths: Map<Id, Point[]>, lead: number): void {
  interface Leg {
    path: Point[];
    k: number; // the leg runs from path[k] to path[k + 1]
    lo: number;
    hi: number;
    key: number;
  }
  const groups = new Map<string, Leg[]>();
  for (const path of paths.values()) {
    for (let k = 1; k + 2 < path.length; k++) {
      const a = path[k];
      const b = path[k + 1];
      const upright = Math.abs(a.x - b.x) < 1e-6;
      const along = upright ? [a.y, b.y] : [a.x, b.x];
      // Which way the line heads after this leg, across the gap (+1 right/down).
      const next = path[k + 2];
      const turn = upright ? Math.sign(next.x - b.x) : Math.sign(next.y - b.y);
      const span = Math.abs(along[1] - along[0]);
      const leg = {
        path,
        k,
        lo: Math.min(...along),
        hi: Math.max(...along),
        key: -turn * span,
      };
      const id = `${upright ? 'v' : 'h'}${Math.round((upright ? a.x : a.y) * 100)}`;
      groups.set(id, [...(groups.get(id) ?? []), leg]);
    }
  }
  for (const [id, legs] of groups) {
    if (legs.length < 2) continue;
    const upright = id[0] === 'v';
    // Runs of legs that overlap along the gap share it; others are left alone.
    legs.sort((p, q) => p.lo - q.lo);
    let run: Leg[] = [];
    let end = -Infinity;
    const flush = () => {
      if (run.length > 1) {
        // Keep the whole bundle within the gap's lead, however many lines share it.
        const gap = Math.min(lead / 3, (lead * 1.5) / (run.length - 1));
        run.sort((p, q) => p.key - q.key);
        run.forEach((leg, i) => {
          const d = (i - (run.length - 1) / 2) * gap;
          for (const p of [leg.path[leg.k], leg.path[leg.k + 1]]) {
            if (upright) p.x += d;
            else p.y += d;
          }
        });
      }
      run = [];
      end = -Infinity;
    };
    for (const leg of legs) {
      if (leg.lo >= end - 0.5) flush();
      run.push(leg);
      end = Math.max(end, leg.hi);
    }
    flush();
  }
}

const OUT: Record<Side, Point> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
};

const grow = (r: Rect, m: number): Rect => ({
  x: r.x - m,
  y: r.y - m,
  w: r.w + 2 * m,
  h: r.h + 2 * m,
});

/** Does the open segment a–b (horizontal or vertical) pass through the inside of `r`? */
function segmentHits(a: Point, b: Point, r: Rect): boolean {
  const eps = 1e-6;
  if (Math.abs(a.y - b.y) < eps) {
    if (a.y <= r.y + eps || a.y >= r.y + r.h - eps) return false;
    return Math.max(a.x, b.x) > r.x + eps && Math.min(a.x, b.x) < r.x + r.w - eps;
  }
  if (a.x <= r.x + eps || a.x >= r.x + r.w - eps) return false;
  return Math.max(a.y, b.y) > r.y + eps && Math.min(a.y, b.y) < r.y + r.h - eps;
}

function pathHits(path: readonly Point[], r: Rect): boolean {
  for (let i = 0; i + 1 < path.length; i++) if (segmentHits(path[i], path[i + 1], r)) return true;
  return false;
}

/** The point a line reaches after leaving its box straight out through `side`. */
function stub(p: Point, side: Side, lead: number): Point {
  const d = OUT[side];
  return { x: p.x + d.x * lead, y: p.y + d.y * lead };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The open channels between boxes: crossings of the lines just outside every
 * box (grown by `margin`) and through each line's ends, with which crossings
 * and steps between neighbors are blocked. Built once per page redraw, then
 * searched for each line that needs a way round.
 */
class ChannelGrid {
  private xs: number[];
  private ys: number[];
  private xi: Map<number, number>;
  private yi: Map<number, number>;
  private nodeBlocked: Uint8Array;
  /** Step from (i, j) to (i+1, j) blocked. */
  private hBlocked: Uint8Array;
  /** Step from (i, j) to (i, j+1) blocked. */
  private vBlocked: Uint8Array;

  constructor(boxes: readonly Rect[], margin: number, extra: readonly Point[]) {
    const walls = boxes.map((r) => grow(r, margin));
    const uniq = (v: number[]) => [...new Set(v.map(r2))].sort((a, b) => a - b);
    this.xs = uniq([...extra.map((p) => p.x), ...walls.flatMap((w) => [w.x, w.x + w.w])]);
    this.ys = uniq([...extra.map((p) => p.y), ...walls.flatMap((w) => [w.y, w.y + w.h])]);
    this.xi = new Map(this.xs.map((x, i) => [x, i]));
    this.yi = new Map(this.ys.map((y, i) => [y, i]));
    const ny = this.ys.length;
    const n = this.xs.length * ny;
    this.nodeBlocked = new Uint8Array(n);
    this.hBlocked = new Uint8Array(n);
    this.vBlocked = new Uint8Array(n);
    for (const w of walls) {
      const i0 = this.xi.get(r2(w.x))!;
      const i1 = this.xi.get(r2(w.x + w.w))!;
      const j0 = this.yi.get(r2(w.y))!;
      const j1 = this.yi.get(r2(w.y + w.h))!;
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const k = i * ny + j;
          const inX = i > i0 && i < i1;
          const inY = j > j0 && j < j1;
          if (inX && inY) this.nodeBlocked[k] = 1;
          if (inY && i < i1) this.hBlocked[k] = 1;
          if (inX && j < j1) this.vBlocked[k] = 1;
        }
      }
    }
  }

  /**
   * A right-angle path from `s` (leaving through `sSide`) to `e` (entering
   * through `eSide`) along open channels: the shortest, with each turn counting
   * extra so it prefers few. Null when there's no way round.
   */
  route(s: Point, sSide: Side, e: Point, eSide: Side, lead: number): Point[] | null {
    const { xs, ys } = this;
    const ny = ys.length;
    const start = stub(s, sSide, lead);
    const goal = stub(e, eSide, lead);
    const si = this.xi.get(r2(start.x));
    const sj = this.yi.get(r2(start.y));
    const gi = this.xi.get(r2(goal.x));
    const gj = this.yi.get(r2(goal.y));
    if (si === undefined || sj === undefined || gi === undefined || gj === undefined) return null;
    const startK = si * ny + sj;
    const goalK = gi * ny + gj;
    if (this.nodeBlocked[startK] || this.nodeBlocked[goalK]) return null;

    // A* over (crossing, heading). Headings: 0 right, 1 down, 2 left, 3 up.
    const headingOf = (d: Point) => (d.x > 0 ? 0 : d.y > 0 ? 1 : d.x < 0 ? 2 : 3);
    const de = OUT[eSide];
    const startH = headingOf(OUT[sSide]);
    const arriveH = headingOf({ x: -de.x, y: -de.y });
    const turn = lead * 3;
    const gx = xs[gi];
    const gy = ys[gj];
    const guess = (k: number) => Math.abs(xs[(k / ny) | 0] - gx) + Math.abs(ys[k % ny] - gy);
    const best = new Float64Array(xs.length * ny * 4).fill(Infinity);
    const prev = new Int32Array(xs.length * ny * 4).fill(-1);
    const heap = new MinHeap();
    const startState = startK * 4 + startH;
    best[startState] = 0;
    heap.push(guess(startK), startState);
    // The last leg runs into the box: arriving any other way costs a turn, and
    // arriving head-on from the far side is no good.
    let found = -1;
    let foundCost = Infinity;
    while (heap.size) {
      const [f, state] = heap.pop();
      if (f >= foundCost) break;
      const k = state >> 2;
      const h = state & 3;
      const cost = best[state];
      if (f > cost + guess(k) + 1e-9) continue; // stale entry
      if (k === goalK) {
        if (h !== (arriveH + 2) % 4) {
          const total = cost + (h === arriveH ? 0 : turn);
          if (total < foundCost) {
            found = state;
            foundCost = total;
          }
        }
        continue;
      }
      const i = (k / ny) | 0;
      const j = k % ny;
      for (let nh = 0; nh < 4; nh++) {
        if (nh === ((h + 2) & 3)) continue; // no doubling back
        let nk: number;
        if (nh === 0) {
          if (i + 1 >= xs.length || this.hBlocked[k]) continue;
          nk = k + ny;
        } else if (nh === 2) {
          if (i === 0 || this.hBlocked[k - ny]) continue;
          nk = k - ny;
        } else if (nh === 1) {
          if (j + 1 >= ny || this.vBlocked[k]) continue;
          nk = k + 1;
        } else {
          if (j === 0 || this.vBlocked[k - 1]) continue;
          nk = k - 1;
        }
        if (this.nodeBlocked[nk]) continue;
        const step =
          nh === 0 || nh === 2
            ? Math.abs(xs[(nk / ny) | 0] - xs[i])
            : Math.abs(ys[nk % ny] - ys[j]);
        const nc = cost + step + (nh === h ? 0 : turn);
        const ns = (nk << 2) | nh;
        if (nc < best[ns]) {
          best[ns] = nc;
          prev[ns] = state;
          heap.push(nc + guess(nk), ns);
        }
      }
    }
    if (found < 0) return null;
    const cells: Point[] = [];
    for (let st = found; st >= 0; st = prev[st]) {
      const k = st >> 2;
      cells.push({ x: xs[(k / ny) | 0], y: ys[k % ny] });
      if (st === startState) break;
    }
    cells.reverse();
    return simplify([s, ...cells, e]);
  }
}

/** A small binary min-heap of [priority, value]. */
class MinHeap {
  private p: number[] = [];
  private v: number[] = [];
  get size() {
    return this.p.length;
  }
  push(priority: number, value: number) {
    const { p, v } = this;
    let i = p.length;
    p.push(priority);
    v.push(value);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (p[up] <= priority) break;
      p[i] = p[up];
      v[i] = v[up];
      i = up;
    }
    p[i] = priority;
    v[i] = value;
  }
  pop(): [number, number] {
    const { p, v } = this;
    const top: [number, number] = [p[0], v[0]];
    const lp = p.pop()!;
    const lv = v.pop()!;
    const n = p.length;
    if (n) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= n) break;
        const r = l + 1;
        const m = r < n && p[r] < p[l] ? r : l;
        if (p[m] >= lp) break;
        p[i] = p[m];
        v[i] = v[m];
        i = m;
      }
      p[i] = lp;
      v[i] = lv;
    }
    return top;
  }
}

/** Drop repeated points and the middle of straight runs. */
function simplify(path: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of path) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < 1e-6 && Math.abs(last.y - p.y) < 1e-6) continue;
    const before = out[out.length - 2];
    if (
      before &&
      ((Math.abs(before.x - last.x) < 1e-6 && Math.abs(last.x - p.x) < 1e-6) ||
        (Math.abs(before.y - last.y) < 1e-6 && Math.abs(last.y - p.y) < 1e-6))
    ) {
      out[out.length - 1] = p;
      continue;
    }
    out.push(p);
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

/**
 * Where the label sits: `t` of the way along the middle leg (0.5 = its middle).
 * Labels that would cover each other slide along their legs (see drawList).
 */
export function connectionLabelPoint(path: readonly Point[], t = 0.5): Point {
  // A plain line or elbow: its middle leg. A detour: its longest leg, where there's room.
  let i = Math.floor((path.length - 1) / 2);
  if (path.length > 4) {
    const len = (k: number) =>
      Math.abs(path[k].x - path[k + 1].x) + Math.abs(path[k].y - path[k + 1].y);
    for (let k = 1; k + 2 < path.length; k++) if (len(k) > len(i)) i = k;
  }
  const a = path[i];
  const b = path[i + 1] ?? a;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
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

/** An off-page flag's size at 100% box size, in points. */
export const OFF_PAGE = { width: 84, height: 24, gap: 56, spacing: 6 };

/**
 * Where a line that continues on another page ends on this one: a flag beside
 * its box, naming the box at the far end. `end` is the far end the flag
 * stands for: 'to' when the signal leaves this page, 'from' when it arrives.
 */
export interface OffPageFlag {
  connection: Connection;
  end: 'from' | 'to';
  /** The box on this page. */
  near: SchematicBlock;
  /** The box on the other page. */
  far: SchematicBlock;
  rect: Rect;
}

/** Whether a line shows on a page: either of its boxes is there. */
export function connectionOnPage(
  c: Connection,
  blocksById: ReadonlyMap<Id, SchematicBlock>,
  sheetId: Id,
): boolean {
  return (
    blocksById.get(c.fromBlockId)?.sheetId === sheetId ||
    blocksById.get(c.toBlockId)?.sheetId === sheetId
  );
}

/** The lines that show on a page, including ones from or to another page. */
export function connectionsOnPage(
  p: { connections: readonly Connection[]; schematicBlocks: readonly SchematicBlock[] },
  sheetId: Id,
): Connection[] {
  const byId = new Map(p.schematicBlocks.map((b) => [b.id, b]));
  return p.connections.filter((c) => connectionOnPage(c, byId, sheetId));
}

/** Whether a line's two boxes are on different pages. */
export function crossesPages(c: Connection, blocksById: ReadonlyMap<Id, SchematicBlock>): boolean {
  const a = blocksById.get(c.fromBlockId);
  const b = blocksById.get(c.toBlockId);
  return !!a && !!b && a.sheetId !== b.sheetId;
}

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Everything one page needs to draw its lines: the lines that show there, their
 * routed paths, and a flag for each line whose other end is on another page.
 * Flags are derived, never stored: beside their box, on the side the signal
 * goes (right when it leaves, left when it arrives), stacked when a box has
 * several, and moved to the other side when a box is in the way.
 */
export function pageConnections(
  p: {
    connections: readonly Connection[];
    schematicBlocks: readonly SchematicBlock[];
    /** With the page's size, flags stay on the paper. */
    sheets?: readonly { id: Id; width: number; height: number }[];
  },
  sheetId: Id,
  scale = 1,
): { connections: Connection[]; routes: Map<Id, Point[]>; flags: OffPageFlag[] } {
  const sheet = p.sheets?.find((s) => s.id === sheetId);
  const margin = 18; // the page border
  const offPaper = (q: Rect) =>
    !!sheet &&
    (q.x < margin ||
      q.y < margin ||
      q.x + q.w > sheet.width - margin ||
      q.y + q.h > sheet.height - margin);
  const byId = new Map(p.schematicBlocks.map((b) => [b.id, b]));
  const blocks = p.schematicBlocks.filter((b) => b.sheetId === sheetId);
  const connections = p.connections.filter((c) => connectionOnPage(c, byId, sheetId));
  const boxes = blocks.map((b) => blockRect(b, scale));

  // Group the flags by box and preferred side, so each group stacks together.
  const groups = new Map<
    string,
    { near: SchematicBlock; right: boolean; list: Omit<OffPageFlag, 'rect'>[] }
  >();
  for (const c of connections) {
    const a = byId.get(c.fromBlockId);
    const b = byId.get(c.toBlockId);
    if (!a || !b || a.sheetId === b.sheetId) continue;
    const leaving = a.sheetId === sheetId;
    const near = leaving ? a : b;
    const key = `${near.id}:${leaving}`;
    const g = groups.get(key) ?? { near, right: leaving, list: [] };
    g.list.push({ connection: c, end: leaving ? 'to' : 'from', near, far: leaving ? b : a });
    groups.set(key, g);
  }
  const w = OFF_PAGE.width * scale;
  const h = OFF_PAGE.height * scale;
  const step = h + OFF_PAGE.spacing * scale;
  const flags: OffPageFlag[] = [];
  const taken: Rect[] = [];
  for (const g of groups.values()) {
    // Steady order: by label, so flags don't swap places as things move.
    g.list.sort((x, y) =>
      x.connection.label.localeCompare(y.connection.label, undefined, { numeric: true }),
    );
    const r = blockRect(g.near, scale);
    const cy = r.y + r.h / 2;
    const place = (right: boolean) =>
      g.list.map((_, i) => ({
        x: right ? r.x + r.w + OFF_PAGE.gap * scale : r.x - OFF_PAGE.gap * scale - w,
        y: cy + (i - (g.list.length - 1) / 2) * step - h / 2,
        w,
        h,
      }));
    const blocked = (rs: Rect[]) =>
      rs.some((q) => boxes.some((b) => overlaps(q, b)) || taken.some((t) => overlaps(q, t)));
    let rects = place(g.right);
    if (blocked(rects) || rects.some(offPaper)) {
      const other = place(!g.right);
      // The other side when it's clear, or when this side runs off the paper and that one doesn't.
      if (
        (!blocked(other) && !other.some(offPaper)) ||
        (rects.some(offPaper) && !other.some(offPaper))
      )
        rects = other;
    }
    // Still off the paper (a box hard against the edge): pull the flags just inside.
    if (sheet)
      rects = rects.map((q) => ({
        ...q,
        x: Math.min(Math.max(q.x, margin), sheet.width - margin - q.w),
        y: Math.min(Math.max(q.y, margin), sheet.height - margin - q.h),
      }));
    g.list.forEach((f, i) => {
      flags.push({ ...f, rect: rects[i] });
      taken.push(rects[i]);
    });
  }

  // Route as if each flag were a box standing in for the far end.
  const flagId = (c: Connection) => `off:${c.id}`;
  const extra = new Map(flags.map((f) => [flagId(f.connection), f.rect]));
  const local = connections.map((c) => {
    const f = flags.find((x) => x.connection.id === c.id);
    if (!f) return c;
    return f.end === 'to' ? { ...c, toBlockId: flagId(c) } : { ...c, fromBlockId: flagId(c) };
  });
  return { connections, routes: routeConnections(local, blocks, scale, extra), flags };
}

/** The flag under `p`, if any. */
export function pickFlag(flags: readonly OffPageFlag[], p: Point): OffPageFlag | null {
  return (
    flags.find(({ rect: r }) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) ??
    null
  );
}
