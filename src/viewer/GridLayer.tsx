/**
 * Grid lines for snap-to-grid, drawn as a repeating CSS background laid over the
 * sheet. The browser moves and scales it with the view, so panning stays smooth.
 * Lines start at the sheet's top-left corner, the same origin snapping uses.
 */

import { gridStepPoints, MIN_GRID_PX } from '../core/grid';
import type { View } from '../core/viewport';
import type { Sheet } from '../model/types';
import { useUiStore } from '../store/uiStore';

const LINE = 'rgba(28, 126, 214, 0.28)'; // the selection blue, faint

export function GridLayer({ sheet, view }: { sheet: Sheet; view: View }) {
  const grid = useUiStore((s) => s.grid);
  if (!grid.snap || !grid.show) return null;
  const step = gridStepPoints(grid.inches, sheet.scale?.realInchesPerPoint);
  if (!step) return null;
  const px = step * view.zoom;
  if (px < MIN_GRID_PX) return null; // zoomed too far out: lines would merge into a wash

  return (
    <div
      className="grid-layer"
      aria-hidden="true"
      style={{
        left: view.x,
        top: view.y,
        width: sheet.width * view.zoom,
        height: sheet.height * view.zoom,
        backgroundImage: `linear-gradient(to right, ${LINE} 1px, transparent 1px), linear-gradient(to bottom, ${LINE} 1px, transparent 1px)`,
        backgroundSize: `${px}px ${px}px`,
      }}
    />
  );
}
