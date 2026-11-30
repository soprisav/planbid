/**
 * Two-click tools: Calibrate and Measure (length). Click the first point, then
 * the second. Shift keeps the line horizontal, vertical or at 45°.
 */

import { distance, snapAngle, type Point } from '../core/geometry';
import { createMeasurement } from '../model/factories';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';

/** Below this many points apart, a second click is treated as an accidental double-click. */
const MIN_SEGMENT_POINTS = 0.5;

/** Where the next point would land, applying Shift-snapping against the first point. */
export function constrainPoint(p: Point, shift: boolean): Point {
  const first = useUiStore.getState().draft[0];
  return first && shift ? snapAngle(first, p) : p;
}

export function handleToolClick(raw: Point, shift: boolean): void {
  const ui = useUiStore.getState();
  const sheetId = ui.activeSheetId;
  if (!sheetId || ui.tool === 'pan') return;

  if (ui.draft.length === 0) {
    ui.setDraft([raw]);
    return;
  }
  const a = ui.draft[0];
  const b = constrainPoint(raw, shift);
  if (distance(a, b) < MIN_SEGMENT_POINTS) return;
  ui.setDraft([]);

  if (ui.tool === 'measure') {
    const m = createMeasurement(sheetId, 'length', [a, b]);
    useProjectStore.getState().addMeasurement(m);
    ui.select(m.id);
  } else {
    ui.setPendingCalibration({ sheetId, a, b });
  }
}

export function toolHint(tool: string, draftLength: number, touch: boolean): string {
  const click = touch ? 'Tap' : 'Click';
  switch (tool) {
    case 'measure':
      return draftLength === 0
        ? `${click} the start point`
        : `${click} the end point${touch ? '' : ' (hold Shift for straight lines)'} · Esc to cancel`;
    case 'calibrate':
      return draftLength === 0
        ? `${click} one end of a known dimension`
        : `${click} the other end${touch ? '' : ' (Shift for straight lines)'} · Esc to cancel`;
    default:
      return touch ? 'Drag to pan · pinch to zoom' : 'Drag to pan · scroll or pinch to zoom';
  }
}
