/**
 * Keyboard edits on the selection: nudge with the arrow keys, duplicate with
 * Cmd/Ctrl+D. Devices and markups only (runs and measurements are reshaped by
 * their dots instead).
 */

import { duplicateDevice, duplicateMarkup, nudgeOffset } from '../model/duplicate';
import { translateMarkup } from '../model/markup';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { getSymbol } from '../symbols/library';

/** Nudges this close together are one undo step. */
const NUDGE_BURST_MS = 800;
let lastNudge = { id: '', at: 0 };

/**
 * Move the selected device or markup for an arrow key. Returns false when
 * nothing movable is selected (the caller can pan instead).
 */
export function nudgeSelection(key: string, shift: boolean): boolean {
  const ui = useUiStore.getState();
  const store = useProjectStore.getState();
  const project = store.project;
  const id = ui.selectedId;
  const view = ui.activeSheetId ? ui.views[ui.activeSheetId] : undefined;
  const delta = nudgeOffset(key, shift, view?.zoom ?? 1);
  if (!project || !id || !delta) return false;

  const device = project.devices.find((d) => d.id === id);
  const markup = device ? undefined : project.markups.find((m) => m.id === id);
  if (!device && !markup) return false;

  // The first nudge of a burst records the undo step; the rest join it.
  const now = performance.now();
  const sameBurst = lastNudge.id === id && now - lastNudge.at < NUDGE_BURST_MS;
  if (!sameBurst) store.checkpoint();
  lastNudge = { id, at: now };

  if (device) {
    store.moveDevice(id, { x: device.position.x + delta.x, y: device.position.y + delta.y }, true);
  } else {
    store.editMarkup(id, (m) => translateMarkup(m, delta.x, delta.y), true);
  }
  return true;
}

/** Duplicate the selected device or markup and select the copy. */
export function duplicateSelection(): boolean {
  const ui = useUiStore.getState();
  const store = useProjectStore.getState();
  const project = store.project;
  const id = ui.selectedId;
  if (!project || !id) return false;

  const device = project.devices.find((d) => d.id === id);
  if (device) {
    const symbol = getSymbol(device.symbolId);
    // Two symbol widths to the right: clear of the original and its corner letters.
    const step = (symbol?.paperSize ?? 18) * 2;
    const copy = duplicateDevice(
      device,
      project.devices.map((d) => d.tag),
      symbol?.tagPrefix ?? 'DEV',
      { x: step, y: 0 },
    );
    store.addDevice(copy);
    ui.select(copy.id);
    return true;
  }
  const markup = project.markups.find((m) => m.id === id);
  if (markup) {
    const copy = duplicateMarkup(markup, { x: 12, y: 12 });
    store.addMarkup(copy);
    ui.select(copy.id);
    return true;
  }
  return false;
}
