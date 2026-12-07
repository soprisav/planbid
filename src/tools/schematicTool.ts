/**
 * Placing boxes on a schematic page: head-end gear from the toolbox (a new
 * device each click) or a device from the plans (one box per pick). Clicks and
 * drops from the side panel both end up here.
 */

import { FRAME_INSET, titleBoxRect } from '../export/drawList';
import { tidyBoxes } from '../model/tidy';
import type { Point } from '../core/geometry';
import { createDevice, newId } from '../model/factories';
import {
  batchLayout,
  framesAt,
  frameMembers,
  framesOnPage,
  inFrame,
  pickFrame,
  type FrameTarget,
} from '../model/frames';
import { NO_ITEMS, type Items } from '../model/selection';
import { nextCableLabel } from '../model/cable';
import { pageConnections } from '../model/connection';
import { portsInUse, suggestPort } from '../model/ports';
import { isSchematic, pickBlock, schematicScale } from '../model/schematic';
import type { Connection, Id, SchematicBlock, SchematicFrame } from '../model/types';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { getSymbol } from '../symbols/library';
import { nextTag } from '../symbols/tags';
import { activeCableType } from './drawTools';
import { snapDevicePoint } from './grid';

/** What a drag from the side panel carries: a plan device or a toolbox symbol. */
export const DRAG_DEVICE = 'application/x-planbid-device';
export const DRAG_SYMBOL = 'application/x-planbid-symbol';

function activeSchematic(): Id | null {
  const ui = useUiStore.getState();
  const p = useProjectStore.getState().project;
  const sheet = p?.sheets.find((s) => s.id === ui.activeSheetId);
  return sheet && isSchematic(sheet) ? sheet.id : null;
}

/** A click on a schematic page with the Symbol tool: place whatever is picked. */
export function placeOnSchematic(p: Point, free = false): boolean {
  const ui = useUiStore.getState();
  if (ui.placingBatch) return placeBatch(p, free);
  if (ui.placingDeviceId) {
    const ok = placeDeviceBlock(ui.placingDeviceId, p, free);
    // One box per pick: the next device comes from the list again.
    ui.pickPlacingDevice(null);
    return ok;
  }
  return ui.activeSymbolId ? placeGear(ui.activeSymbolId, p, free) : false;
}

/** Add a box for an existing device (usually from the plans) and select it. */
export function placeDeviceBlock(deviceId: Id, at: Point, free = false): boolean {
  const p = snapDevicePoint(at, free);
  const sheetId = activeSchematic();
  const project = useProjectStore.getState().project;
  if (!sheetId || !project?.devices.some((d) => d.id === deviceId)) return false;
  const block: SchematicBlock = { id: newId(), sheetId, deviceId, position: { x: p.x, y: p.y } };
  useProjectStore.getState().addItems({ ...NO_ITEMS, blocks: [block] });
  settleIntoFrames({ ...NO_ITEMS, blocks: [block] });
  useUiStore.getState().select(block.id);
  return true;
}

/** New head-end gear from the toolbox: a device (next tag) and its box, one undo step. */
export function placeGear(symbolId: string, at: Point, free = false): boolean {
  const p = snapDevicePoint(at, free);
  const sheetId = activeSchematic();
  const project = useProjectStore.getState().project;
  const symbol = getSymbol(symbolId);
  if (!sheetId || !project || !symbol || symbol.use !== 'schematic') return false;
  const ui = useUiStore.getState();
  const tag = nextTag(
    symbol.tagPrefix,
    project.devices.map((d) => d.tag),
  );
  const device = createDevice(symbol, sheetId, p, tag, {
    room: ui.stickyRoom.trim() || null,
    system: ui.stickySystem.trim() || undefined,
  });
  const block: SchematicBlock = {
    id: newId(),
    sheetId,
    deviceId: device.id,
    position: { ...device.position },
  };
  useProjectStore.getState().addItems({ ...NO_ITEMS, devices: [device], blocks: [block] });
  settleIntoFrames({ ...NO_ITEMS, blocks: [block] });
  ui.select(block.id);
  return true;
}

/** The box size on a page (1 = normal). */
export function pageScale(sheetId: Id | null | undefined): number {
  const p = useProjectStore.getState().project;
  return schematicScale(p?.sheets.find((s) => s.id === sheetId));
}

/** The usual ports of the device a box shows (from its symbol's library). */
export function blockPorts(blockId: Id): string[] {
  const p = useProjectStore.getState().project;
  const b = p?.schematicBlocks.find((x) => x.id === blockId);
  const d = p?.devices.find((x) => x.id === b?.deviceId);
  return (d && getSymbol(d.symbolId)?.portList) ?? [];
}

/**
 * A click with the Connect tool on a schematic page: the first box clicked is
 * where the signal comes from, the second where it goes; the line gets the
 * picked cable type, the next label in its series, and the first free port at
 * each end that suits the cable (when the device lists its ports). A click
 * off the boxes cancels. Returns the new connection's id when one was made.
 */
export function handleConnectClick(p: Point, tolerance: number): Id | null {
  const ui = useUiStore.getState();
  const store = useProjectStore.getState();
  const project = store.project;
  const sheetId = activeSchematic();
  if (!project || !sheetId) return null;
  const block = pickBlock(
    project.schematicBlocks.filter((b) => b.sheetId === sheetId),
    p,
    tolerance,
    pageScale(sheetId),
  );
  const from = ui.connectFromId;
  if (!block) {
    ui.setConnectFrom(null);
    return null;
  }
  if (!from || from === block.id) {
    ui.setConnectFrom(block.id);
    return null;
  }
  const type = activeCableType();
  if (!type) return null;
  const port = (blockId: Id, end: 'from' | 'to') =>
    suggestPort(blockPorts(blockId), portsInUse(project.connections, blockId), type.name, end) ??
    undefined;
  // The "from" box may be on another page: pick it, switch pages, click the "to" box.
  const fromBlock = project.schematicBlocks.find((b) => b.id === from);
  if (!fromBlock) {
    ui.setConnectFrom(block.id);
    return null;
  }
  const connection: Connection = {
    id: newId(),
    sheetId: fromBlock.sheetId,
    fromBlockId: from,
    toBlockId: block.id,
    cableTypeId: type.id,
    label: nextCableLabel(type, [...project.cableRuns, ...project.connections]),
    notes: '',
  };
  const fromPort = port(from, 'from');
  const toPort = port(block.id, 'to');
  if (fromPort) connection.fromPort = fromPort;
  if (toPort) connection.toPort = toPort;
  store.addItems({ ...NO_ITEMS, connections: [connection] });
  ui.setConnectFrom(null);
  return connection.id;
}

/** The connections on a page (including ones to other pages), their paths and off-page flags. */
export function connectionsOn(sheetId: Id): ReturnType<typeof pageConnections> {
  const p = useProjectStore.getState().project;
  return pageConnections(
    {
      connections: p?.connections ?? [],
      schematicBlocks: p?.schematicBlocks ?? [],
      sheets: p?.sheets,
    },
    sheetId,
    pageScale(sheetId),
  );
}

/** The frames on a page with their outlines and boxes. */
export function framesOn(sheetId: Id) {
  const p = useProjectStore.getState().project;
  return p ? framesOnPage(p, sheetId, pageScale(sheetId)) : [];
}

/** The frame a click on a page picks (its title or border). */
export function pickFrameAt(sheetId: Id, at: Point, tolerance: number): SchematicFrame | null {
  return pickFrame(framesOn(sheetId), at, tolerance, pageScale(sheetId));
}

/** `items` plus the boxes inside any frame among them, so a frame moves with its boxes. */
export function withFrameBoxes(items: Items): Items {
  if (!items.frames.length) return items;
  const sheetId = items.frames[0].sheetId;
  const inside = framesOn(sheetId)
    .filter(({ frame }) => items.frames.some((f) => f.id === frame.id))
    .flatMap(({ members }) => members);
  const have = new Set(items.blocks.map((b) => b.id));
  return { ...items, blocks: [...items.blocks, ...inside.filter((b) => !have.has(b.id))] };
}

/**
 * After boxes are placed or dragged: a box that now sits inside a room or
 * rack frame gets that room or rack on its device (the innermost frame of each
 * kind wins). Frames moving along, and their kind, are left out, so dragging a
 * rack frame into a room frame gives its boxes that room but keeps their rack.
 * `live`: part of the undo step already recorded for the move or placement.
 */
export function settleIntoFrames(moved: Items, live = true): void {
  const store = useProjectStore.getState();
  const p = store.project;
  if (!p || !moved.blocks.length) return;
  const sheetId = moved.blocks[0].sheetId;
  const movingKinds = new Set(moved.frames.map((f) => f.kind));
  const movingIds = new Set(moved.frames.map((f) => f.id));
  const frames = framesOn(sheetId).filter(({ frame }) => !movingIds.has(frame.id));
  const changes = new Map<string, { kind: SchematicFrame['kind']; name: string; ids: Id[] }>();
  for (const m of moved.blocks) {
    const b = p.schematicBlocks.find((x) => x.id === m.id);
    const d = b && p.devices.find((x) => x.id === b.deviceId);
    if (!b || !d) continue;
    for (const kind of ['room', 'rack'] as const) {
      if (movingKinds.has(kind)) continue;
      const holding = frames
        .filter(
          ({ frame, rect }) =>
            frame.kind === kind &&
            framesAt([{ frame, rect }], b.position, pageScale(sheetId)).length,
        )
        .sort((x, y) => x.rect.w * x.rect.h - y.rect.w * y.rect.h);
      const target = holding[0]?.frame;
      if (!target || inFrame(d, target)) continue;
      const key = `${kind}:${target.name}`;
      const entry = changes.get(key) ?? { kind, name: target.name, ids: [] };
      entry.ids.push(d.id);
      changes.set(key, entry);
    }
  }
  for (const { kind, name, ids } of changes.values()) {
    store.putInFrame({ deviceIds: ids, kind, name }, live);
  }
}

/**
 * Put devices in the frame `target` names (creating a new frame on the page,
 * or reusing one there with the same kind and name), adding `addBlocks` with
 * them: one undo step. `anchor` places a new frame (its boxes then size it).
 */
export function applyFrameTarget(
  target: FrameTarget,
  sheetId: Id,
  deviceIds: readonly Id[],
  addBlocks: readonly SchematicBlock[] = [],
  anchor: Point = { x: 72, y: 72 },
): void {
  const store = useProjectStore.getState();
  const p = store.project;
  if (!p) return;
  if (target.mode === 'none') {
    if (addBlocks.length) {
      store.addItems({ ...NO_ITEMS, blocks: [...addBlocks] });
      settleIntoFrames({ ...NO_ITEMS, blocks: [...addBlocks] });
    }
    return;
  }
  if (target.mode === 'existing') {
    const f = p.schematicFrames.find((x) => x.id === target.frameId);
    if (!f) return;
    store.putInFrame({ deviceIds, kind: f.kind, name: f.name, addBlocks });
    return;
  }
  const name = target.name.trim();
  if (!name) return;
  const same = p.schematicFrames.find(
    (f) =>
      f.sheetId === sheetId &&
      f.kind === target.kind &&
      inFrame({ [target.kind]: name } as never, f),
  );
  store.putInFrame({
    deviceIds,
    kind: target.kind,
    name,
    addBlocks,
    addFrame: same
      ? undefined
      : { id: newId(), sheetId, kind: target.kind, name, position: anchor },
  });
}

/**
 * A click on the page while a batch of ticked devices is waiting: lay their
 * boxes out in columns from `at` (snapped to the grid) and put them in the
 * chosen frame, as one undo step. Selects the new boxes.
 */
export function placeBatch(at: Point, free = false): boolean {
  const ui = useUiStore.getState();
  const batch = ui.placingBatch;
  const sheetId = activeSchematic();
  const p = useProjectStore.getState().project;
  if (!batch || !sheetId || !p) return false;
  const ids = batch.deviceIds.filter((id) => p.devices.some((d) => d.id === id));
  const start = snapDevicePoint(at, free);
  const spots = batchLayout(ids.length, start, pageScale(sheetId));
  const blocks: SchematicBlock[] = ids.map((deviceId, i) => ({
    id: newId(),
    sheetId,
    deviceId,
    position: snapDevicePoint(spots[i], free),
  }));
  applyFrameTarget(batch.target, sheetId, ids, blocks, start);
  ui.setPlacingBatch(null);
  ui.setSelection(blocks.map((b) => b.id));
  return blocks.length > 0;
}

/**
 * Tidy up boxes in signal-flow order (sources left, what they feed to the
 * right), one undo step. `scope`: the whole page (frames move as one piece),
 * one frame's boxes, or the given boxes. Snaps to the grid when it's on.
 */
export function tidyUp(
  sheetId: Id,
  scope: { page: true } | { frameId: Id } | { blockIds: readonly Id[] },
): void {
  const store = useProjectStore.getState();
  const p = store.project;
  if (!p) return;
  const onPage = p.schematicBlocks.filter((b) => b.sheetId === sheetId);
  let ids: Id[];
  let keepFrames = true;
  if ('page' in scope) ids = onPage.map((b) => b.id);
  else if ('frameId' in scope) {
    const f = p.schematicFrames.find((x) => x.id === scope.frameId);
    ids = f ? frameMembers(f, onPage, p.devices).map((b) => b.id) : [];
    keepFrames = false;
  } else ids = [...scope.blockIds];
  const sheet = p.sheets.find((x) => x.id === sheetId);
  // Inside the page border, clear of the title box and cable key in the bottom-right.
  const m = FRAME_INSET + 18;
  const area = sheet
    ? { x: m, y: m, w: sheet.width - 2 * m, h: titleBoxRect(sheet).y - 110 - m }
    : undefined;
  const centers = tidyBoxes(p, sheetId, ids, pageScale(sheetId), keepFrames, area);
  for (const [id, c] of centers) centers.set(id, snapDevicePoint(c));
  store.placeBlocks(centers);
}
