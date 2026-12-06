/**
 * Snap-to-grid math for placing symbols. The grid is square, measured in real
 * inches (e.g. 12 = a 1 ft grid), with its origin at the sheet's top-left corner.
 */

import type { Point } from './geometry';

/** Grid sizes offered in the Symbols panel, in real inches. */
export const GRID_SIZES: readonly { inches: number; label: string }[] = [
  { inches: 3, label: '3"' },
  { inches: 6, label: '6"' },
  { inches: 12, label: `1'` },
  { inches: 24, label: `2'` },
  { inches: 48, label: `4'` },
];

export const DEFAULT_GRID_INCHES = 12;

/**
 * Grid sizes on schematic pages, in inches of paper (schematics have no real
 * scale). 1/8" lines a box's middle up with its neighbors' at every size.
 */
export const SCHEMATIC_GRID_SIZES: readonly { inches: number; label: string }[] = [
  { inches: 1 / 16, label: '1/16"' },
  { inches: 1 / 8, label: '1/8"' },
  { inches: 1 / 4, label: '1/4"' },
  { inches: 1 / 2, label: '1/2"' },
];

export const DEFAULT_SCHEMATIC_GRID_INCHES = 1 / 8;

/**
 * Grid spacing in sheet points on any sheet: on a schematic page, its paper
 * size (72 points to the inch); on a plan, its real size through the scale.
 */
export function sheetGridStep(
  sheet: { kind?: string; scale?: { realInchesPerPoint: number } | null },
  grid: { inches: number; paperInches: number },
): number | null {
  if (sheet.kind === 'schematic') return grid.paperInches > 0 ? grid.paperInches * 72 : null;
  return gridStepPoints(grid.inches, sheet.scale?.realInchesPerPoint);
}

/** Below this many screen pixels between lines, the grid isn't drawn (it would be a gray wash). */
export const MIN_GRID_PX = 6;

/** Grid spacing in sheet points for this scale, or null when the sheet has no scale. */
export function gridStepPoints(
  gridInches: number,
  realInchesPerPoint: number | undefined,
): number | null {
  if (!realInchesPerPoint || realInchesPerPoint <= 0 || gridInches <= 0) return null;
  return gridInches / realInchesPerPoint;
}

/** The nearest grid crossing to `p` (sheet points). */
export function snapToGrid(p: Point, step: number): Point {
  return { x: Math.round(p.x / step) * step, y: Math.round(p.y / step) * step };
}

/**
 * SVG path data for the grid lines visible on screen: `step` apart in sheet
 * points, starting at the sheet's top-left, clipped to the sheet and the screen.
 * Screen position = sheet × zoom + offset, the same as everything else drawn.
 */
export function gridLines(
  sheet: { width: number; height: number },
  view: { zoom: number; x: number; y: number },
  screen: { width: number; height: number },
  step: number,
): string {
  const { zoom } = view;
  // Visible part of the sheet, in sheet points.
  const x0 = Math.max(0, -view.x / zoom);
  const x1 = Math.min(sheet.width, (screen.width - view.x) / zoom);
  const y0 = Math.max(0, -view.y / zoom);
  const y1 = Math.min(sheet.height, (screen.height - view.y) / zoom);
  if (x0 >= x1 || y0 >= y1) return '';
  const sx = (x: number) => (x * zoom + view.x).toFixed(2);
  const sy = (y: number) => (y * zoom + view.y).toFixed(2);
  const parts: string[] = [];
  for (let k = Math.ceil(x0 / step); k * step <= x1; k++) {
    parts.push(`M${sx(k * step)} ${sy(y0)}V${sy(y1)}`);
  }
  for (let k = Math.ceil(y0 / step); k * step <= y1; k++) {
    parts.push(`M${sx(x0)} ${sy(k * step)}H${sx(x1)}`);
  }
  return parts.join('');
}
