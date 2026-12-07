/**
 * Room and rack frames on schematic pages. A frame holds no list of boxes:
 * its boxes are the ones on its page whose device has its room (or rack), and
 * it wraps around them. Putting a box in a frame means giving its device that
 * room or rack. Pure: no stores, no DOM.
 */

import type { Point } from '../core/geometry';
import type { Rect } from '../core/shapes';
import { BLOCK, blockRect } from './schematic';
import type { Device, Id, SchematicBlock, SchematicFrame } from './types';

/** Frame layout on paper at 100% box size, in points. */
export const FRAME = {
  /** Space between the frame and the boxes in it. */
  pad: 12,
  /** The title band at the top (kind and name). */
  title: 14,
  /** Size while empty. */
  emptyWidth: 216,
  emptyHeight: 90,
};

/** The device field a frame sets. */
export const frameField = (kind: SchematicFrame['kind']): 'room' | 'rack' => kind;

const same = (a: string | null | undefined, b: string) =>
  !!a && a.trim().toLowerCase() === b.trim().toLowerCase();

/** Does the device belong in the frame (has its room or rack)? */
export function inFrame(
  d: Pick<Device, 'room' | 'rack'>,
  f: Pick<SchematicFrame, 'kind' | 'name'>,
): boolean {
  return same(f.kind === 'room' ? d.room : d.rack, f.name);
}

/** The boxes inside a frame: on its page, showing a device with its room or rack. */
export function frameMembers(
  f: SchematicFrame,
  blocks: readonly SchematicBlock[],
  devices: readonly Device[],
): SchematicBlock[] {
  return blocks.filter((b) => {
    if (b.sheetId !== f.sheetId) return false;
    const d = devices.find((x) => x.id === b.deviceId);
    return !!d && inFrame(d, f);
  });
}

/**
 * The frame's outline: around its boxes (with room for the title band on top
 * and an "Also on" note under the lowest box), or its own spot while empty.
 */
export function frameRect(f: SchematicFrame, members: readonly SchematicBlock[], scale = 1): Rect {
  const pad = FRAME.pad * scale;
  const title = FRAME.title * scale;
  if (!members.length) {
    return {
      x: f.position.x,
      y: f.position.y,
      w: FRAME.emptyWidth * scale,
      h: FRAME.emptyHeight * scale,
    };
  }
  const rects = members.map((b) => blockRect(b, scale));
  const x0 = Math.min(...rects.map((r) => r.x)) - pad;
  const y0 = Math.min(...rects.map((r) => r.y)) - pad - title;
  const x1 = Math.max(...rects.map((r) => r.x + r.w)) + pad;
  const y1 = Math.max(...rects.map((r) => r.y + r.h)) + pad + BLOCK.noteSize * scale;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Every frame on a page with its outline, in drawing order. */
export function framesOnPage(
  p: {
    schematicFrames: readonly SchematicFrame[];
    schematicBlocks: readonly SchematicBlock[];
    devices: readonly Device[];
  },
  sheetId: Id,
  scale = 1,
): { frame: SchematicFrame; rect: Rect; members: SchematicBlock[] }[] {
  // One frame per room or rack name on a page (an older project may hold two).
  const seen = new Set<string>();
  const out = p.schematicFrames
    .filter((f) => {
      const key = `${f.kind}:${f.name.trim().toLowerCase()}`;
      if (f.sheetId !== sheetId || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((frame) => {
      const members = frameMembers(frame, p.schematicBlocks, p.devices);
      return { frame, rect: frameRect(frame, members, scale), members };
    });
  // A room and a rack round the same boxes would start at the same corner, titles on top of
  // each other: the bigger one steps out around the smaller, so both titles show.
  const title = FRAME.title * scale;
  const step = { side: (FRAME.pad / 2) * scale, top: title + 4 * scale };
  const bySize = [...out].sort((a, b) => a.rect.w * a.rect.h - b.rect.w * b.rect.h);
  for (let i = 0; i < bySize.length; i++) {
    for (let guard = 0; guard < bySize.length; guard++) {
      const r = bySize[i].rect;
      const clash = bySize
        .slice(0, i)
        .some(
          ({ rect: q }) => Math.abs(q.y - r.y) < title * 1.5 && q.x < r.x + r.w && r.x < q.x + q.w,
        );
      if (!clash) break;
      bySize[i].rect = {
        x: r.x - step.side,
        y: r.y - step.top,
        w: r.w + 2 * step.side,
        h: r.h + step.top + step.side,
      };
    }
  }
  return out;
}

const contains = (r: Rect, p: Point, m = 0) =>
  p.x >= r.x - m && p.x <= r.x + r.w + m && p.y >= r.y - m && p.y <= r.y + r.h + m;

/**
 * The frame a click picks: on its title band or within `tolerance` of its
 * border (clicks inside a frame go to the page or the boxes, not the frame).
 * The top-most one wins.
 */
export function pickFrame(
  frames: readonly { frame: SchematicFrame; rect: Rect }[],
  p: Point,
  tolerance: number,
  scale = 1,
): SchematicFrame | null {
  for (let i = frames.length - 1; i >= 0; i--) {
    const { frame, rect: r } = frames[i];
    if (!contains(r, p, tolerance)) continue;
    const onTitle = p.y <= r.y + FRAME.title * scale;
    const inner = {
      x: r.x + tolerance,
      y: r.y + tolerance,
      w: r.w - 2 * tolerance,
      h: r.h - 2 * tolerance,
    };
    if (onTitle || inner.w <= 0 || inner.h <= 0 || !contains(inner, p)) return frame;
  }
  return null;
}

/**
 * The frames a box dropped with its middle at `p` lands in. A frame fits
 * snugly round its boxes, so a box counts as in once it overlaps the edge by
 * about half its height (or a quarter of its width): drop it against the frame.
 */
export function framesAt(
  frames: readonly { frame: SchematicFrame; rect: Rect }[],
  p: Point,
  scale = 1,
): SchematicFrame[] {
  const mx = BLOCK.width * scale * 0.25;
  const my = BLOCK.height * scale * 0.5;
  return frames
    .filter(
      ({ rect: r }) =>
        p.x >= r.x - mx && p.x <= r.x + r.w + mx && p.y >= r.y - my && p.y <= r.y + r.h + my,
    )
    .map(({ frame }) => frame);
}

/** The room or rack names already in use in the project, for pick lists. */
export function namesInUse(devices: readonly Device[], kind: SchematicFrame['kind']): string[] {
  const names = devices.map((d) => (kind === 'room' ? d.room : d.rack)?.trim()).filter(Boolean);
  return [...new Set(names as string[])].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true }),
  );
}

/**
 * Where a batch of boxes goes when placed at `at` (the top-left box's middle):
 * columns of up to `perColumn` boxes, in the order given.
 */
export function batchLayout(n: number, at: Point, scale = 1, perColumn = 6): Point[] {
  const dx = (BLOCK.width + 36) * scale;
  const dy = (BLOCK.height + 18) * scale;
  return Array.from({ length: n }, (_, i) => ({
    x: at.x + Math.floor(i / perColumn) * dx,
    y: at.y + (i % perColumn) * dy,
  }));
}

/** Where boxes go: no frame, a frame on the page, or a new room or rack frame. */
export type FrameTarget =
  | { mode: 'none' }
  | { mode: 'existing'; frameId: Id }
  | { mode: 'new'; kind: SchematicFrame['kind']; name: string };

/** The room (or rack) the devices all share, to suggest as a new frame's name. */
export function sharedName(
  devices: readonly Pick<Device, 'room' | 'rack'>[],
  kind: SchematicFrame['kind'],
): string {
  const names = new Set(devices.map((d) => (kind === 'room' ? d.room : d.rack)?.trim() || ''));
  return names.size === 1 ? [...names][0] : '';
}

/** Can boxes go there yet? (A new frame needs a name.) */
export function targetReady(t: FrameTarget): boolean {
  return t.mode !== 'new' || t.name.trim().length > 0;
}
