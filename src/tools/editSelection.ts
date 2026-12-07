/**
 * Edits on the selection (one item or a Shift+click group): nudge with the arrow
 * keys, duplicate, copy / cut / paste, delete, select all. The keyboard and the
 * side panel's buttons both call these.
 */

import { connectionsOnPage } from '../model/connection';
import { pageScale, withFrameBoxes } from './schematicTool';
import type { Point } from '../core/geometry';
import { screenToSheet } from '../core/viewport';
import { nudgeOffset } from '../model/duplicate';
import {
  copyItems,
  itemCount,
  itemIds,
  itemsByIds,
  itemsCenter,
  type Items,
} from '../model/selection';
import { BLOCK, isSchematic, isSchematicDevice } from '../model/schematic';
import type { Device, Id } from '../model/types';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { getSymbol } from '../symbols/library';
import { activeGridStep, snapDevicePoint } from './grid';

/** Nudges this close together are one undo step. */
const NUDGE_BURST_MS = 800;
let lastNudge = { key: '', at: 0 };

/** What's copied (Cmd/Ctrl+C or X). Kept in the page, so it lasts until the tab closes. */
let clipboard: Items | null = null;

/** Where the mouse is over the plan (sheet points), so a paste lands there. */
let hover: { sheetId: Id; point: Point } | null = null;

/** The viewer reports the pointer here as it moves (null when it leaves). */
export function setHoverPoint(sheetId: Id, point: Point | null): void {
  hover = point ? { sheetId, point } : null;
}

export function hasClipboard(): boolean {
  return clipboard !== null;
}

/** The selected items, as they are now. */
export function selectionItems(): Items | null {
  const project = useProjectStore.getState().project;
  const ids = useUiStore.getState().selectedIds;
  if (!project || !ids.length) return null;
  const items = itemsByIds(project, ids);
  return itemCount(items) ? items : null;
}

const prefixFor = (d: Device) => getSymbol(d.symbolId)?.tagPrefix ?? 'DEV';

/**
 * `offset` adjusted so the first device lands on a grid crossing, when snapping
 * is on. `free` (Alt held while dragging) skips the snap.
 */
export function snapOffset(items: Items, offset: Point, free = false): Point {
  // Boxes snap by their middle, so boxes side by side line up and lines between them run straight.
  const first = items.devices[0] ?? items.blocks[0];
  if (!first || free || !activeGridStep()) return offset;
  const to = snapDevicePoint({ x: first.position.x + offset.x, y: first.position.y + offset.y });
  return { x: to.x - first.position.x, y: to.y - first.position.y };
}

/**
 * Move the selection for an arrow key. Returns false when nothing movable is
 * selected (the caller pans instead). A lone cable run or measurement doesn't
 * move (they're reshaped by their dots, and one is selected right after you
 * draw it, so arrows keep panning); in a group they move along.
 */
export function nudgeSelection(key: string, shift: boolean): boolean {
  const ui = useUiStore.getState();
  const store = useProjectStore.getState();
  const view = ui.activeSheetId ? ui.views[ui.activeSheetId] : undefined;
  const delta = nudgeOffset(key, shift, view?.zoom ?? 1);
  const picked = selectionItems();
  if (!picked || !delta) return false;
  const all = withFrameBoxes(picked);
  const items: Items =
    itemCount(all) > 1 ? all : { ...all, cableRuns: [], measurements: [], connections: [] };
  if (!itemCount(items)) return false;

  // The first nudge of a burst records the undo step; the rest join it.
  const burstKey = ui.selectedIds.join(',');
  const now = performance.now();
  if (!(lastNudge.key === burstKey && now - lastNudge.at < NUDGE_BURST_MS)) store.checkpoint();
  lastNudge = { key: burstKey, at: now };

  // With devices on the grid, step one grid square (Shift: 10) and stay on a crossing.
  const grid = items.devices.length || items.blocks.length ? activeGridStep() : null;
  let offset = delta;
  if (grid) {
    const n = (shift ? 10 : 1) * grid;
    offset = snapOffset(items, { x: Math.sign(delta.x) * n, y: Math.sign(delta.y) * n });
  }
  store.moveItems(items, offset.x, offset.y, true);
  return true;
}

/** Add copies of `items` to the active sheet, moved by `offset`, and select them. */
function placeCopies(items: Items, offset: Point): boolean {
  const ui = useUiStore.getState();
  const store = useProjectStore.getState();
  const project = store.project;
  const sheetId = ui.activeSheetId;
  if (!project || !sheetId) return false;
  // Boxes belong on schematic pages; symbols, runs and measurements on plans. Markups go anywhere.
  const toSchematic = isSchematic(project.sheets.find((s) => s.id === sheetId));
  const fitting: Items = toSchematic
    ? { ...items, devices: [], cableRuns: [], measurements: [] }
    : { ...items, blocks: [] };
  if (!itemCount(fitting)) return false;
  const copies = copyItems(fitting, project, sheetId, snapOffset(fitting, offset), prefixFor, (d) =>
    isSchematicDevice(d, project.sheets),
  );
  store.addItems(copies);
  ui.setSelection(itemIds(copies));
  return true;
}

/**
 * Duplicate the selection beside itself and select the copy. With devices:
 * two symbol widths to the right, clear of the original and its corner letters
 * (on the grid, a whole number of grid squares). Otherwise a little down-right.
 */
export function duplicateSelection(): boolean {
  const items = selectionItems();
  if (!items) return false;
  const first = items.devices[0];
  let offset = { x: 12, y: 12 };
  if (items.blocks.length && !first) {
    // Boxes: the copy goes right below, clear of the "Also on" note.
    offset = { x: 0, y: (BLOCK.height + 14) * pageScale(useUiStore.getState().activeSheetId) };
  } else if (first) {
    const width = (getSymbol(first.symbolId)?.paperSize ?? 18) * 2;
    const grid = activeGridStep();
    offset = { x: grid ? Math.max(1, Math.ceil(width / grid)) * grid : width, y: 0 };
  }
  return placeCopies(items, offset);
}

/** Cmd/Ctrl+C: remember the selection for pasting. */
export function copySelection(): boolean {
  const items = selectionItems();
  if (!items) return false;
  clipboard = structuredClone(items);
  return true;
}

/** Cmd/Ctrl+X: copy, then delete. */
export function cutSelection(): boolean {
  if (!copySelection()) return false;
  deleteSelection();
  return true;
}

/**
 * Cmd/Ctrl+V: copies of what was copied, centered where the mouse is over the
 * plan (or the middle of the view), on the sheet you're looking at. Paste again
 * for more copies; tags and cable labels keep counting up.
 */
export function pasteClipboard(): boolean {
  const ui = useUiStore.getState();
  const sheetId = ui.activeSheetId;
  const center = clipboard && itemsCenter(clipboard);
  if (!clipboard || !center || !sheetId) return false;
  const at = hover?.sheetId === sheetId ? hover.point : viewCenter(sheetId);
  if (!at) return false;
  // Pasting where the copy would sit on top of what was copied (or of the last
  // paste), with the mouse still: step each copy a little down and right instead.
  const step = activeGridStep() ?? 12 * pageScale(sheetId);
  const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < step * 2;
  const fromHere = itemIds(clipboard).length > 0 && clipboardSheet(clipboard) === sheetId;
  let n = 0;
  if (lastPaste && lastPaste.sheetId === sheetId && near(lastPaste.at, at)) n = lastPaste.n + 1;
  else if (fromHere && near(at, center)) n = 1;
  lastPaste = { sheetId, at, n };
  const offset = n ? { x: n * step, y: n * step } : { x: at.x - center.x, y: at.y - center.y };
  return placeCopies(clipboard, offset);
}

/** The last paste, so pasting again without moving the mouse steps along. */
let lastPaste: { sheetId: Id; at: Point; n: number } | null = null;

/** The sheet the copied items came from (the first one's). */
function clipboardSheet(items: Items): Id | null {
  const all = [
    ...items.devices,
    ...items.blocks,
    ...items.markups,
    ...items.cableRuns,
    ...items.measurements,
    ...items.frames,
  ];
  return all[0]?.sheetId ?? null;
}

/** The sheet point in the middle of the viewer. */
function viewCenter(sheetId: Id): Point | null {
  const v = useUiStore.getState().views[sheetId];
  const el = document.querySelector('.viewer');
  if (!v || !el) return null;
  const r = el.getBoundingClientRect();
  return screenToSheet(v, { x: r.width / 2, y: r.height / 2 });
}

/** Delete everything selected, as one undo step. */
export function deleteSelection(): boolean {
  const ui = useUiStore.getState();
  if (!ui.selectedIds.length) return false;
  useProjectStore.getState().removeItems(ui.selectedIds);
  ui.select(null);
  return true;
}

/** Cmd/Ctrl+A: select every device, markup, cable run and measurement on this sheet. */
export function selectAllOnSheet(): boolean {
  const ui = useUiStore.getState();
  const p = useProjectStore.getState().project;
  const sheetId = ui.activeSheetId;
  if (!p || !sheetId) return false;
  const on = <T extends { id: Id; sheetId: Id }>(l: T[]) =>
    l.filter((x) => x.sheetId === sheetId).map((x) => x.id);
  // On a schematic page the boxes are what you see; head-end gear's own device is never picked.
  const schematic = isSchematic(p.sheets.find((s) => s.id === sheetId));
  ui.setSelection([
    ...(schematic ? on(p.schematicBlocks) : on(p.devices)),
    ...(schematic ? connectionsOnPage(p, sheetId).map((c) => c.id) : []),
    ...(schematic ? on(p.schematicFrames) : []),
    ...on(p.markups),
    ...on(p.cableRuns),
    ...on(p.measurements),
  ]);
  if (ui.tool !== 'select') ui.setTool('select');
  return true;
}
