/**
 * Placing boxes on a schematic page: head-end gear from the toolbox (a new
 * device each click) or a device from the plans (one box per pick). Clicks and
 * drops from the side panel both end up here.
 */

import type { Point } from '../core/geometry';
import { createDevice, newId } from '../model/factories';
import { NO_ITEMS } from '../model/selection';
import { nextCableLabel } from '../model/cable';
import { routeConnections } from '../model/connection';
import { portsInUse, suggestPort } from '../model/ports';
import { isSchematic, pickBlock, schematicScale } from '../model/schematic';
import type { Connection, Id, SchematicBlock } from '../model/types';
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
  const connection: Connection = {
    id: newId(),
    sheetId,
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

/** The connections on a page and their routed paths. */
export function connectionsOn(sheetId: Id): {
  connections: Connection[];
  routes: Map<Id, Point[]>;
} {
  const p = useProjectStore.getState().project;
  const connections = (p?.connections ?? []).filter((c) => c.sheetId === sheetId);
  const blocks = (p?.schematicBlocks ?? []).filter((b) => b.sheetId === sheetId);
  return { connections, routes: routeConnections(connections, blocks, pageScale(sheetId)) };
}
