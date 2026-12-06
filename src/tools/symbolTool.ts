/** Symbol tool: each click places a device; the tool stays active for the next one. */

import { distance, type Point } from '../core/geometry';
import { createDevice } from '../model/factories';
import type { Device } from '../model/types';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { getSymbol } from '../symbols/library';
import { nextTag } from '../symbols/tags';
import { snapDevicePoint } from './grid';

/** Place the active symbol at `p`, on the grid when snapping is on (unless `free`: Alt held). */
export function placeSymbol(p: Point, free = false): Device | null {
  const ui = useUiStore.getState();
  const project = useProjectStore.getState().project;
  const symbol = ui.activeSymbolId ? getSymbol(ui.activeSymbolId) : undefined;
  // Head-end gear goes on schematic pages only (tools/schematicTool.ts).
  if (!project || !ui.activeSheetId || !symbol || symbol.use !== 'plan') return null;
  const tag = nextTag(
    symbol.tagPrefix,
    project.devices.map((d) => d.tag),
  );
  const device = createDevice(symbol, ui.activeSheetId, snapDevicePoint(p, free), tag, {
    room: ui.stickyRoom.trim() || null,
    system: ui.stickySystem.trim() || undefined,
  });
  useProjectStore.getState().addDevice(device);
  ui.select(device.id);
  return device;
}

/** Top-most device under `p` (sheet points), with `tolerance` extra grab room. */
export function pickDevice(devices: readonly Device[], p: Point, tolerance: number): Device | null {
  for (let i = devices.length - 1; i >= 0; i--) {
    const d = devices[i];
    const size = getSymbol(d.symbolId)?.paperSize ?? 16;
    if (distance(d.position, p) <= size / 2 + tolerance) return d;
  }
  return null;
}
