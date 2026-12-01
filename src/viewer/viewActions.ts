import { zoomAt } from '../core/viewport';
import { useUiStore } from '../store/uiStore';

/** Zoom the active sheet around the middle of the viewer. */
export function zoomActiveBy(factor: number): void {
  const ui = useUiStore.getState();
  const id = ui.activeSheetId;
  const v = id ? ui.views[id] : undefined;
  const el = document.querySelector('.viewer');
  if (!id || !v || !el) return;
  const r = el.getBoundingClientRect();
  ui.setView(id, zoomAt(v, factor, { x: r.width / 2, y: r.height / 2 }));
}

/** Pan the active sheet by (dx, dy) screen pixels (arrow keys with nothing selected). */
export function panActiveBy(dx: number, dy: number): void {
  const ui = useUiStore.getState();
  const id = ui.activeSheetId;
  const v = id ? ui.views[id] : undefined;
  if (!id || !v) return;
  ui.setView(id, { ...v, x: v.x + dx, y: v.y + dy });
}
