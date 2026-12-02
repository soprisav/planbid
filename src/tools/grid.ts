/**
 * Snap-to-grid for symbols: where a device placed or dragged at `p` should land.
 * Only devices snap; cable points, measurements and markups never do.
 */

import type { Point } from '../core/geometry';
import { gridStepPoints, snapToGrid } from '../core/grid';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';

/** Grid spacing (sheet points) on the active sheet, or null when snapping is off or impossible. */
export function activeGridStep(): number | null {
  const ui = useUiStore.getState();
  if (!ui.grid.snap) return null;
  const sheet = useProjectStore.getState().project?.sheets.find((s) => s.id === ui.activeSheetId);
  return gridStepPoints(ui.grid.inches, sheet?.scale?.realInchesPerPoint);
}

/** `p` snapped to the grid when snapping is on. `free` (Alt held) skips the snap. */
export function snapDevicePoint(p: Point, free = false): Point {
  const step = free ? null : activeGridStep();
  return step ? snapToGrid(p, step) : p;
}
