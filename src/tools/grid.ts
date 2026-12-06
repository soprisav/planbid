/**
 * Snap-to-grid for symbols and schematic boxes: where one placed or dragged at
 * `p` should land. Only devices and boxes snap; cable points, measurements,
 * markups and connection lines never do.
 */

import type { Point } from '../core/geometry';
import { sheetGridStep, snapToGrid } from '../core/grid';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';

/** Grid spacing (sheet points) on the active sheet, or null when snapping is off or impossible. */
export function activeGridStep(): number | null {
  const ui = useUiStore.getState();
  if (!ui.grid.snap) return null;
  const sheet = useProjectStore.getState().project?.sheets.find((s) => s.id === ui.activeSheetId);
  return sheet ? sheetGridStep(sheet, ui.grid) : null;
}

/** `p` snapped to the grid when snapping is on. `free` (Alt held) skips the snap. */
export function snapDevicePoint(p: Point, free = false): Point {
  const step = free ? null : activeGridStep();
  return step ? snapToGrid(p, step) : p;
}
