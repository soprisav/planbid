/**
 * Groups of selected things (Shift+click) and the clipboard: which items an id
 * list names, moving them together, and making pasted copies. Pure: the
 * stores and tools call these and apply the result.
 */

import type { Point } from '../core/geometry';
import { nextTag } from '../symbols/tags';
import { duplicateDevice, duplicateMarkup } from './duplicate';
import { newId } from './factories';
import { translateMarkup } from './markup';
import type {
  CableRun,
  CableType,
  Connection,
  Device,
  Id,
  Markup,
  Measurement,
  Project,
  SchematicBlock,
  SchematicFrame,
} from './types';

/** Some of a project's things, by kind. */
export interface Items {
  devices: Device[];
  markups: Markup[];
  cableRuns: CableRun[];
  measurements: Measurement[];
  /** Boxes on schematic pages. */
  blocks: SchematicBlock[];
  /** Lines between boxes. */
  connections: Connection[];
  /** Room and rack frames on schematic pages. */
  frames: SchematicFrame[];
}

export const NO_ITEMS: Items = {
  devices: [],
  markups: [],
  cableRuns: [],
  measurements: [],
  blocks: [],
  connections: [],
  frames: [],
};

/** The project's items whose ids are in `ids` (unknown ids are skipped). */
export function itemsByIds(p: Project, ids: readonly Id[]): Items {
  const set = new Set(ids);
  return {
    devices: p.devices.filter((d) => set.has(d.id)),
    markups: p.markups.filter((m) => set.has(m.id)),
    cableRuns: p.cableRuns.filter((r) => set.has(r.id)),
    measurements: p.measurements.filter((m) => set.has(m.id)),
    blocks: p.schematicBlocks.filter((b) => set.has(b.id)),
    connections: p.connections.filter((c) => set.has(c.id)),
    frames: (p.schematicFrames ?? []).filter((f) => set.has(f.id)),
  };
}

export function itemCount(items: Items): number {
  return (
    items.devices.length +
    items.markups.length +
    items.cableRuns.length +
    items.measurements.length +
    items.blocks.length +
    items.connections.length +
    items.frames.length
  );
}

export function itemIds(items: Items): Id[] {
  return [
    ...items.devices.map((d) => d.id),
    ...items.markups.map((m) => m.id),
    ...items.cableRuns.map((r) => r.id),
    ...items.measurements.map((m) => m.id),
    ...items.blocks.map((b) => b.id),
    ...items.connections.map((c) => c.id),
    ...items.frames.map((f) => f.id),
  ];
}

/** Every point that places a markup (its corners, ends, text corner, tip). */
function markupPoints(m: Markup): Point[] {
  switch (m.kind) {
    case 'rect':
    case 'ellipse':
    case 'cloud':
    case 'highlight':
      return [
        { x: m.rect.x, y: m.rect.y },
        { x: m.rect.x + m.rect.w, y: m.rect.y + m.rect.h },
      ];
    case 'text':
      return [m.position];
    case 'callout':
      return [m.tip, m.position];
    default:
      return m.points;
  }
}

/**
 * The middle of the box around the items' placing points (device centers, shape
 * corners and ends): where a paste lines up with the pointer. Null when empty.
 */
export function itemsCenter(items: Items): Point | null {
  const pts = [
    ...items.devices.map((d) => d.position),
    ...items.markups.flatMap(markupPoints),
    ...items.cableRuns.flatMap((r) => r.points),
    ...items.measurements.flatMap((m) => m.points),
    ...items.blocks.map((b) => b.position),
  ];
  if (!pts.length) return null;
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  return {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    y: (Math.min(...ys) + Math.max(...ys)) / 2,
  };
}

const shift = (q: Point, dx: number, dy: number): Point => ({ x: q.x + dx, y: q.y + dy });

/**
 * The items moved by (dx, dy), ids unchanged. A moved cable run's end that is
 * attached to a device staying put keeps its place on that device (the run
 * stretches); `devices` is every device in the project, to find where they are.
 */
export function translateItems(
  items: Items,
  dx: number,
  dy: number,
  devices: readonly Device[],
): Items {
  const moving = new Set(items.devices.map((d) => d.id));
  const staying = (id: Id | null) =>
    id && !moving.has(id) ? devices.find((d) => d.id === id) : undefined;
  return {
    devices: items.devices.map((d) => ({ ...d, position: shift(d.position, dx, dy) })),
    markups: items.markups.map((m) => translateMarkup(m, dx, dy)),
    cableRuns: items.cableRuns.map((r) => {
      const points = r.points.map((q) => shift(q, dx, dy));
      const from = staying(r.fromDeviceId);
      const to = staying(r.toDeviceId);
      if (from) points[0] = { ...from.position };
      if (to) points[points.length - 1] = { ...to.position };
      return { ...r, points };
    }),
    measurements: items.measurements.map((m) => ({
      ...m,
      points: m.points.map((q) => shift(q, dx, dy)),
    })),
    blocks: items.blocks.map((b) => ({ ...b, position: shift(b.position, dx, dy) })),
    // Lines are routed from their boxes; nothing of theirs moves.
    connections: items.connections,
    frames: items.frames.map((f) => ({ ...f, position: shift(f.position, dx, dy) })),
  };
}

/**
 * Copies of `items` for pasting onto `sheetId`, moved by `offset`: new ids, the
 * next free device tags (SPK-03 → the next SPK number in the project) and cable
 * labels. A copied run stays attached to a device only when that device is
 * copied too (then it attaches to the copy); otherwise its end is left free.
 * `prefixFor` gives a device's symbol tag prefix, for tags renamed by hand.
 */
export function copyItems(
  items: Items,
  project: Pick<Project, 'devices' | 'cableRuns' | 'cableTypes'> &
    Partial<Pick<Project, 'connections'>>,
  sheetId: Id,
  offset: Point,
  prefixFor: (d: Device) => string,
  /** Devices that are head-end gear (home on a schematic page): copying a block copies them. */
  isSchematicDevice: (d: Device) => boolean = () => false,
): Items {
  const tags = project.devices.map((d) => d.tag);
  const newIdFor = new Map<Id, Id>();
  const devices = items.devices.map((d) => {
    const copy = { ...duplicateDevice(d, tags, prefixFor(d), offset), sheetId };
    tags.push(copy.tag);
    newIdFor.set(d.id, copy.id);
    return copy;
  });

  // Labels already used, by runs and connections alike.
  const runs: { label: string; cableTypeId: Id }[] = [
    ...project.cableRuns,
    ...(project.connections ?? []),
  ];
  const cableRuns = items.cableRuns.map((r) => {
    const copy: CableRun = {
      ...r,
      id: newId(),
      sheetId,
      label: nextRunLabel(r, project.cableTypes, runs),
      points: r.points.map((q) => shift(q, offset.x, offset.y)),
      fromDeviceId: (r.fromDeviceId && newIdFor.get(r.fromDeviceId)) || null,
      toDeviceId: (r.toDeviceId && newIdFor.get(r.toDeviceId)) || null,
    };
    runs.push(copy);
    return copy;
  });

  // Blocks: a plan device gets another box (flagged "also on"); head-end gear is copied as new
  // gear with the next tag (two blocks of the same gear copy to one new device).
  const gearCopies = new Map<Id, Device>();
  const blocks = items.blocks.map((b) => {
    const d = project.devices.find((x) => x.id === b.deviceId);
    let deviceId = b.deviceId;
    if (d && isSchematicDevice(d)) {
      let copy = gearCopies.get(d.id);
      if (!copy) {
        copy = { ...duplicateDevice(d, tags, prefixFor(d), offset), sheetId };
        tags.push(copy.tag);
        gearCopies.set(d.id, copy);
        devices.push(copy);
      }
      deviceId = copy.id;
    }
    const copy = {
      ...b,
      id: newId(),
      sheetId,
      deviceId,
      position: shift(b.position, offset.x, offset.y),
    };
    newIdFor.set(b.id, copy.id);
    return copy;
  });

  // A line comes along only when both of its boxes do.
  const connections: Connection[] = [];
  for (const c of items.connections) {
    const from = newIdFor.get(c.fromBlockId);
    const to = newIdFor.get(c.toBlockId);
    if (!from || !to) continue;
    const copy = {
      ...c,
      id: newId(),
      sheetId,
      fromBlockId: from,
      toBlockId: to,
      label: nextRunLabel(c, project.cableTypes, runs),
    };
    runs.push(copy);
    connections.push(copy);
  }

  return {
    devices,
    blocks,
    connections,
    markups: items.markups.map((m) => ({ ...duplicateMarkup(m, offset), sheetId })),
    cableRuns,
    measurements: items.measurements.map((m) => ({
      ...m,
      id: newId(),
      sheetId,
      points: m.points.map((q) => shift(q, offset.x, offset.y)),
    })),
    // Frames aren't copied: copied boxes keep their room and rack, and land in
    // whichever frame on the target page has it.
    frames: [],
  };
}

/** The next label in the run's own series (D-004 → the next D number). */
function nextRunLabel(
  r: { label: string; cableTypeId: Id },
  types: readonly CableType[],
  runs: readonly { label: string }[],
): string {
  const type = types.find((t) => t.id === r.cableTypeId);
  const prefix =
    /^([A-Z0-9]+)-\d+$/.exec(r.label)?.[1] ?? (type?.labelPrefix.trim().toUpperCase() || 'C');
  return nextTag(
    prefix,
    runs.map((x) => x.label),
    3,
  );
}
