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
