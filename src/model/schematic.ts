/**
 * Schematic pages: blank pages where devices are drawn as labeled boxes
 * ("blocks"). Pure: no stores, no DOM.
 *
 * Two kinds of device appear on a schematic:
 * - Plan devices (a TV placed on a floor plan). Their blocks only show them;
 *   removing a block never deletes the device.
 * - Head-end gear (a control processor, a switch) added from the schematic
 *   toolbox. Such a device has no plan symbol: its `sheetId` is a schematic page
 *   that holds one of its blocks, and it goes when its last block goes.
 */

import type { Point } from '../core/geometry';
import type { Rect } from '../core/shapes';
import { deviceTagText } from './deviceLabel';
import type { Device, Id, Project, SchematicBlock, Sheet } from './types';

export function isSchematic(sheet: Pick<Sheet, 'kind'> | undefined | null): boolean {
  return sheet?.kind === 'schematic';
}

/** Block size and layout on paper, in points. */
export const BLOCK = {
  width: 144, // 2"
  height: 40,
  corner: 3,
  line: 1,
  pad: 6,
  /** The device's symbol tile at the left of the box. */
  tile: 22,
  tagSize: 8.5,
  textSize: 7,
  roomSize: 6.5,
  /** The "Also on …" note under a box shown more than once. */
  noteSize: 6,
};

/** Box sizes offered per schematic page (1 = normal). */
export const SCHEMATIC_SCALES: readonly { value: number; label: string }[] = [
  { value: 0.5, label: '50%' },
  { value: 0.75, label: '75%' },
  { value: 1, label: '100%' },
  { value: 1.25, label: '125%' },
  { value: 1.5, label: '150%' },
  { value: 2, label: '200%' },
];

/** How big boxes, lines and their text are drawn on a schematic page. */
export function schematicScale(sheet: Pick<Sheet, 'schematicScale'> | undefined | null): number {
  const s = sheet?.schematicScale;
  return s && Number.isFinite(s) && s > 0 ? s : 1;
}

/** The box a block covers, on a page drawn at `scale`. */
export function blockRect(b: Pick<SchematicBlock, 'position'>, scale = 1): Rect {
  const w = BLOCK.width * scale;
  const h = BLOCK.height * scale;
  return { x: b.position.x - w / 2, y: b.position.y - h / 2, w, h };
}

/** Top-most block under `p` (sheet points), with `tolerance` extra grab room. */
export function pickBlock(
  blocks: readonly SchematicBlock[],
  p: Point,
  tolerance: number,
  scale = 1,
): SchematicBlock | null {
  for (let i = blocks.length - 1; i >= 0; i--) {
    const r = blockRect(blocks[i], scale);
    if (
      p.x >= r.x - tolerance &&
      p.x <= r.x + r.w + tolerance &&
      p.y >= r.y - tolerance &&
      p.y <= r.y + r.h + tolerance
    ) {
      return blocks[i];
    }
  }
  return null;
}

/** The text lines in a block: tag (with size / quantity), what it is, and the room. */
export function blockLines(
  d: Device,
  symbolName: string,
): { tag: string; what: string; room: string } {
  const product = [d.manufacturer, d.model].filter(Boolean).join(' ');
  return { tag: deviceTagText(d), what: product || symbolName, room: d.room ?? '' };
}

/** A device whose home is a schematic page: head-end gear, not on any plan. */
export function isSchematicDevice(d: Pick<Device, 'sheetId'>, sheets: readonly Sheet[]): boolean {
  return isSchematic(sheets.find((s) => s.id === d.sheetId));
}

/**
 * Where else a block's device is shown, for the note under the box: "Also on
 * Schematic 2" or "Also on this page". Null when this is its only block.
 */
export function alsoOnText(
  block: SchematicBlock,
  blocks: readonly SchematicBlock[],
  sheets: readonly Sheet[],
): string | null {
  const others = blocks.filter((b) => b.deviceId === block.deviceId && b.id !== block.id);
  if (!others.length) return null;
  const names: string[] = [];
  for (const b of others) {
    const name =
      b.sheetId === block.sheetId
        ? 'this page'
        : (sheets.find((s) => s.id === b.sheetId)?.name ?? '?');
    if (!names.includes(name)) names.push(name);
  }
  return `Also on ${names.join(', ')}`;
}

/** Shorten `text` with "…" until it fits `maxWidth`. */
export function fitText(text: string, maxWidth: number, width: (t: string) => number): string {
  if (width(text) <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (width(text.slice(0, mid).trimEnd() + '…') <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo ? text.slice(0, lo).trimEnd() + '…' : '…';
}

/**
 * Keeps blocks and head-end gear consistent after something was removed
 * (blocks, devices or a schematic page):
 * - blocks whose device or page is gone are dropped;
 * - head-end gear with no block left is deleted;
 * - head-end gear whose home page no longer shows it moves home to a page that does;
 * - connections lose nothing silently: one whose box is gone is removed.
 * Returns `p` itself when nothing needed fixing.
 */
export function reconcileSchematic(p: Project): Project {
  const schematicIds = new Set(p.sheets.filter(isSchematic).map((s) => s.id));
  const deviceIds = new Set(p.devices.map((d) => d.id));
  const blocks = p.schematicBlocks.filter(
    (b) => deviceIds.has(b.deviceId) && schematicIds.has(b.sheetId),
  );

  const blocksOf = new Map<Id, SchematicBlock[]>();
  for (const b of blocks) blocksOf.set(b.deviceId, [...(blocksOf.get(b.deviceId) ?? []), b]);

  let devicesChanged = false;
  const gone = new Set<Id>();
  const devices: Device[] = [];
  for (const d of p.devices) {
    // A device whose home is a missing page was head-end gear on a deleted schematic.
    const homeIsSchematic =
      schematicIds.has(d.sheetId) || !p.sheets.some((s) => s.id === d.sheetId);
    if (!homeIsSchematic) {
      devices.push(d);
      continue;
    }
    const mine = blocksOf.get(d.id) ?? [];
    if (!mine.length) {
      gone.add(d.id);
      devicesChanged = true;
    } else if (!mine.some((b) => b.sheetId === d.sheetId)) {
      devices.push({ ...d, sheetId: mine[0].sheetId, position: { ...mine[0].position } });
      devicesChanged = true;
    } else {
      devices.push(d);
    }
  }

  const blocksChanged = blocks.length !== p.schematicBlocks.length;
  // Lines go with either of their boxes.
  const blockIds = new Set(blocks.map((b) => b.id));
  const connections = p.connections.filter(
    (c) => blockIds.has(c.fromBlockId) && blockIds.has(c.toBlockId),
  );
  const connectionsChanged = connections.length !== p.connections.length;
  if (!blocksChanged && !devicesChanged && !connectionsChanged) return p;
  return {
    ...p,
    devices,
    schematicBlocks: blocksChanged ? blocks : p.schematicBlocks,
    connections: connectionsChanged ? connections : p.connections,
    // Runs never attach to head-end gear today, but stay safe if one did.
    cableRuns: gone.size
      ? p.cableRuns.map((r) =>
          (r.fromDeviceId && gone.has(r.fromDeviceId)) || (r.toDeviceId && gone.has(r.toDeviceId))
            ? {
                ...r,
                fromDeviceId: r.fromDeviceId && gone.has(r.fromDeviceId) ? null : r.fromDeviceId,
                toDeviceId: r.toDeviceId && gone.has(r.toDeviceId) ? null : r.toDeviceId,
              }
            : r,
        )
      : p.cableRuns,
  };
}

/** A name for a new schematic page: "Schematic 1", "Schematic 2"… (the first one free). */
export function nextSchematicName(sheets: readonly Sheet[]): string {
  const names = new Set(sheets.map((s) => s.name));
  let n = 1;
  while (names.has(`Schematic ${n}`)) n++;
  return `Schematic ${n}`;
}

/**
 * Devices drawn on any of these sheets: placed there, or shown there as a block.
 * Each device once, in project order.
 */
export function devicesShownOn(
  p: { devices: readonly Device[]; schematicBlocks: readonly SchematicBlock[] },
  sheetIds: Iterable<Id>,
): Device[] {
  const ids = new Set(sheetIds);
  const viaBlock = new Set(
    p.schematicBlocks.filter((b) => ids.has(b.sheetId)).map((b) => b.deviceId),
  );
  return p.devices.filter((d) => ids.has(d.sheetId) || viaBlock.has(d.id));
}
