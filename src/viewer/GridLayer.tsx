/**
 * Grid lines for snap-to-grid. Each visible line is placed at its exact screen
 * position with the same math as the symbols (screen = sheet × zoom + offset), so
 * snapped symbols always sit on a crossing. (A repeating CSS background was tried
 * first: Safari rounds its tile size to whole pixels, so the grid drifted off the
 * symbols as you panned.) Lines start at the sheet's top-left, the snapping origin.
 */

import { gridLines, MIN_GRID_PX, sheetGridStep } from '../core/grid';
import type { View } from '../core/viewport';
import type { Sheet } from '../model/types';
import { useUiStore } from '../store/uiStore';

const LINE = 'rgba(28, 126, 214, 0.28)'; // the selection blue, faint

interface Props {
  sheet: Sheet;
  view: View;
  size: { width: number; height: number };
}

export function GridLayer({ sheet, view, size }: Props) {
  const grid = useUiStore((s) => s.grid);
  if (!grid.snap || !grid.show) return null;
  const snapStep = sheetGridStep(sheet, grid);
  if (!snapStep) return null;
  // Zoomed out, every line would be a gray wash: draw every 2nd, 4th… line instead
  // (still on crossings you snap to). Up to 8×, then hide it.
  let step = snapStep;
  while (step * view.zoom < MIN_GRID_PX && step < snapStep * 8) step *= 2;
  if (step * view.zoom < MIN_GRID_PX) return null;

  const d = gridLines(sheet, view, size, step);
  if (!d) return null;
  return (
    <svg className="grid-layer" width={size.width} height={size.height} aria-hidden="true">
      <path d={d} stroke={LINE} strokeWidth={1} fill="none" />
    </svg>
  );
}
