/**
 * Tidy up a schematic page: lay boxes out in the direction the signal flows,
 * left to right. Sources (boxes nothing feeds) go in the first column, and
 * each box sits one column right of the furthest box that feeds it, so lines
 * run forward. Within a column, boxes are ordered to sit level with what they
 * connect to (a few up-and-down passes), which keeps lines from crossing.
 *
 * On a whole page, each room or rack frame moves as one piece, its own boxes
 * tidied inside it, so frames never get pulled apart. Pure: returns new box
 * centers; the caller stores them in one undo step.
 */

import type { Point } from '../core/geometry';
import type { Rect } from '../core/shapes';
import { frameMembers, frameRect } from './frames';
import { blockRect } from './schematic';
import type { Connection, Device, Id, SchematicBlock, SchematicFrame } from './types';

/** Space between columns (room for line labels) and between boxes in a column, at 100%. */
export const TIDY = { columnGap: 72, rowGap: 24 };

interface Node {
  id: string;
  w: number;
  h: number;
  /** Where it is now, to keep the order when nothing else decides it. */
  y: number;
}

/**
 * Columns and rows for `nodes` joined by `edges` (from → to). Returns each
 * node's top-left, with the whole layout's top-left at (0, 0).
 */
export function flowLayout(
  nodes: readonly Node[],
  edges: readonly [string, string][],
  gap: { x: number; y: number },
  /** The room there is: a column taller than this is split, and columns wider wrap into bands. */
  limit: { w: number; h: number } = { w: Infinity, h: Infinity },
): Map<string, Point> {
  const ids = new Set(nodes.map((n) => n.id));
  const out = new Map<string, string[]>();
  const inn = new Map<string, string[]>();
  for (const n of nodes) {
    out.set(n.id, []);
    inn.set(n.id, []);
  }
  const seen = new Set<string>();
  for (const [a, b] of edges) {
    if (a === b || !ids.has(a) || !ids.has(b) || seen.has(`${a}>${b}`)) continue;
    seen.add(`${a}>${b}`);
    out.get(a)!.push(b);
    inn.get(b)!.push(a);
  }

  // Loops (A feeds B feeds A) can't all run forward: drop the edges that close one.
  const order = [...nodes].sort((p, q) => p.y - q.y);
  const state = new Map<string, 1 | 2>();
  const back = new Set<string>();
  const visit = (v: string) => {
    state.set(v, 1);
    for (const w of out.get(v)!) {
      if (state.get(w) === 1) back.add(`${v}>${w}`);
      else if (!state.has(w)) visit(w);
    }
    state.set(v, 2);
  };
  // Start from the sources so loops break at their far end.
  for (const n of order) if (!inn.get(n.id)!.length && !state.has(n.id)) visit(n.id);
  for (const n of order) if (!state.has(n.id)) visit(n.id);
  const fwdIn = (v: string) => inn.get(v)!.filter((u) => !back.has(`${u}>${v}`));
  const fwdOut = (v: string) => out.get(v)!.filter((w) => !back.has(`${v}>${w}`));

  // Column: one past the furthest box that feeds it.
  const col = new Map<string, number>();
  const colOf = (v: string): number => {
    const known = col.get(v);
    if (known !== undefined) return known;
    col.set(v, 0); // guards against any loop left over
    const c = Math.max(-1, ...fwdIn(v).map(colOf)) + 1;
    col.set(v, c);
    return c;
  };
  for (const n of nodes) colOf(n.id);
  // A box with nothing feeding it sits just before what it feeds, not far out at the left.
  for (const n of [...nodes].sort((p, q) => col.get(q.id)! - col.get(p.id)!)) {
    if (fwdIn(n.id).length) continue;
    const next = fwdOut(n.id).map((w) => col.get(w)!);
    if (next.length) col.set(n.id, Math.max(0, Math.min(...next) - 1));
  }

  const columns: string[][] = [];
  for (const n of order) (columns[col.get(n.id)!] ??= []).push(n.id);
  const filled = columns.filter(Boolean);

  // Order each column by where its neighbors sit (the barycenter method), a few passes each way.
  const rank = new Map<string, number>();
  const setRanks = () => filled.forEach((c) => c.forEach((v, i) => rank.set(v, i)));
  setRanks();
  const neighbors = (v: string, dir: 'in' | 'out') => (dir === 'in' ? fwdIn(v) : fwdOut(v));
  for (let pass = 0; pass < 4; pass++) {
    const dir = pass % 2 === 0 ? 'in' : 'out';
    const cols = dir === 'in' ? filled : [...filled].reverse();
    for (const c of cols) {
      const key = new Map(
        c.map((v) => {
          const ns = neighbors(v, dir);
          return [
            v,
            ns.length ? ns.reduce((s, u) => s + rank.get(u)!, 0) / ns.length : rank.get(v)!,
          ];
        }),
      );
      c.sort((p, q) => key.get(p)! - key.get(q)! || rank.get(p)! - rank.get(q)!);
      c.forEach((v, i) => rank.set(v, i));
    }
  }

  // A column too tall for the page splits into side-by-side columns, in order.
  const size = new Map(nodes.map((n) => [n.id, n]));
  const split: string[][] = [];
  for (const c of filled) {
    let part: string[] = [];
    let h = 0;
    for (const v of c) {
      const vh = size.get(v)!.h;
      if (part.length && h + gap.y + vh > limit.h) {
        split.push(part);
        part = [];
        h = 0;
      }
      h += (part.length ? gap.y : 0) + vh;
      part.push(v);
    }
    if (part.length) split.push(part);
  }

  // Columns left to right; when they'd run past the page, the rest start a new band below.
  const widthOf = (c: string[]) => Math.max(...c.map((v) => size.get(v)!.w));
  const heightOf = (c: string[]) =>
    c.reduce((s, v) => s + size.get(v)!.h, 0) + (c.length - 1) * gap.y;
  const bands: string[][][] = [[]];
  let used = 0;
  for (const c of split) {
    const band = bands[bands.length - 1];
    const w = widthOf(c);
    if (band.length && used + gap.x + w > limit.w) {
      bands.push([c]);
      used = w;
    } else {
      used += (band.length ? gap.x : 0) + w;
      band.push(c);
    }
  }

  // Each band's columns are stacked and centered on its tallest.
  const at = new Map<string, Point>();
  let top = 0;
  for (const band of bands) {
    const tallest = Math.max(0, ...band.map(heightOf));
    let x = 0;
    for (const c of band) {
      const w = widthOf(c);
      let y = top + (tallest - heightOf(c)) / 2;
      for (const v of c) {
        const n = size.get(v)!;
        at.set(v, { x: x + (w - n.w) / 2, y });
        y += n.h + gap.y;
      }
      x += w + gap.x;
    }
    top += tallest + gap.y * 2;
  }
  return at;
}

/**
 * New centers for the boxes `blockIds` on a page. With `keepFrames`, each room
 * or rack frame on the page holding some of them moves as one piece (rack
 * frames claim their boxes first). The layout starts where the boxes' top-left
 * corner is now.
 */
export function tidyBoxes(
  p: {
    schematicBlocks: readonly SchematicBlock[];
    connections: readonly Connection[];
    devices: readonly Device[];
    schematicFrames: readonly SchematicFrame[];
  },
  sheetId: Id,
  blockIds: readonly Id[],
  scale = 1,
  keepFrames = false,
  /** Where boxes may go (the page inside its border); the layout stays inside when it can. */
  area?: Rect,
): Map<Id, Point> {
  const want = new Set(blockIds);
  const boxes = p.schematicBlocks.filter((b) => b.sheetId === sheetId && want.has(b.id));
  if (boxes.length < 2) return new Map();
  const gap = { x: TIDY.columnGap * scale, y: TIDY.rowGap * scale };
  const rectOf = new Map(boxes.map((b) => [b.id, blockRect(b, scale)]));
  const unitOf = new Map<Id, string>(); // box → its piece (a frame, or itself)
  const groups: { id: string; frame: SchematicFrame; members: SchematicBlock[] }[] = [];
  if (keepFrames) {
    const frames = p.schematicFrames
      .filter((f) => f.sheetId === sheetId)
      .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'rack' ? -1 : 1));
    for (const f of frames) {
      const members = frameMembers(f, boxes, p.devices).filter((b) => !unitOf.has(b.id));
      if (!members.length) continue;
      const id = `frame:${f.id}`;
      members.forEach((b) => unitOf.set(b.id, id));
      groups.push({ id, frame: f, members });
    }
  }
  for (const b of boxes) if (!unitOf.has(b.id)) unitOf.set(b.id, b.id);

  const edgesWithin = (keep: (b: Id) => boolean, as: (b: Id) => string) =>
    p.connections
      .filter((c) => keep(c.fromBlockId) && keep(c.toBlockId))
      .map((c): [string, string] => [as(c.fromBlockId), as(c.toBlockId)]);
  const boxNode = (b: SchematicBlock): Node => {
    const r = rectOf.get(b.id)!;
    return { id: b.id, w: r.w, h: r.h, y: r.y };
  };

  // Each frame's boxes, tidied inside it; the frame's outline gives the piece's size.
  const inside = new Map<string, { rect: Rect; centers: Map<Id, Point> }>();
  for (const g of groups) {
    const ids = new Set(g.members.map((b) => b.id));
    const layout = flowLayout(
      g.members.map(boxNode),
      edgesWithin(
        (b) => ids.has(b),
        (b) => b,
      ),
      gap,
      area ? { w: area.w - 4 * TIDY.rowGap * scale, h: area.h / 2 } : undefined,
    );
    const centers = new Map(
      g.members.map((b) => {
        const r = rectOf.get(b.id)!;
        const tl = layout.get(b.id)!;
        return [b.id, { x: tl.x + r.w / 2, y: tl.y + r.h / 2 }];
      }),
    );
    const moved = g.members.map((b) => ({ ...b, position: centers.get(b.id)! }));
    inside.set(g.id, { rect: frameRect(g.frame, moved, scale), centers });
  }

  const units: Node[] = [
    ...groups.map((g) => {
      const r = inside.get(g.id)!.rect;
      const now = frameRect(g.frame, g.members, scale);
      return { id: g.id, w: r.w, h: r.h, y: now.y };
    }),
    ...boxes.filter((b) => unitOf.get(b.id) === b.id).map(boxNode),
  ];
  const layout = flowLayout(
    units,
    edgesWithin(
      (b) => want.has(b) && unitOf.has(b),
      (b) => unitOf.get(b)!,
    ),
    gap,
    area ? { w: area.w, h: area.h } : undefined,
  );

  // Start where the boxes start now, moved back in if the layout would run off the page.
  const now = [...rectOf.values()];
  let x0 = Math.min(...now.map((r) => r.x));
  let y0 = Math.min(...now.map((r) => r.y));
  if (area) {
    const placed = units.map((u) => ({ ...u, ...layout.get(u.id)! }));
    const w = Math.max(...placed.map((u) => u.x + u.w));
    const h = Math.max(...placed.map((u) => u.y + u.h));
    x0 = Math.max(area.x, Math.min(x0, area.x + area.w - w));
    y0 = Math.max(area.y, Math.min(y0, area.y + area.h - h));
  }
  const result = new Map<Id, Point>();
  for (const b of boxes) {
    const u = unitOf.get(b.id)!;
    const tl = layout.get(u)!;
    if (u === b.id) {
      const r = rectOf.get(b.id)!;
      result.set(b.id, { x: x0 + tl.x + r.w / 2, y: y0 + tl.y + r.h / 2 });
    } else {
      const { rect, centers } = inside.get(u)!;
      const c = centers.get(b.id)!;
      result.set(b.id, { x: x0 + tl.x + (c.x - rect.x), y: y0 + tl.y + (c.y - rect.y) });
    }
  }
  return result;
}
