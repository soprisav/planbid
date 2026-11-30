/**
 * The view transform: how sheet space maps onto the screen.
 *
 *   screen = sheet × zoom + (x, y)
 *
 * `zoom` is screen (CSS) pixels per PDF point. Pure math, no DOM.
 */

import type { Point } from './geometry';

export interface View {
  zoom: number;
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export const MIN_ZOOM = 0.02;
export const MAX_ZOOM = 64;

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function sheetToScreen(view: View, p: Point): Point {
  return { x: p.x * view.zoom + view.x, y: p.y * view.zoom + view.y };
}

export function screenToSheet(view: View, p: Point): Point {
  return { x: (p.x - view.x) / view.zoom, y: (p.y - view.y) / view.zoom };
}

/** Zoom by `factor`, keeping the sheet point under `anchor` (screen) fixed. */
export function zoomAt(view: View, factor: number, anchor: Point): View {
  const zoom = clampZoom(view.zoom * factor);
  const sheetPt = screenToSheet(view, anchor);
  return { zoom, x: anchor.x - sheetPt.x * zoom, y: anchor.y - sheetPt.y * zoom };
}

export function panBy(view: View, dx: number, dy: number): View {
  return { ...view, x: view.x + dx, y: view.y + dy };
}

/** View that fits the whole sheet in the container, centered, with padding. */
export function fitView(sheet: Size, container: Size, padding = 24): View {
  const availW = Math.max(1, container.width - padding * 2);
  const availH = Math.max(1, container.height - padding * 2);
  const zoom = clampZoom(Math.min(availW / sheet.width, availH / sheet.height));
  return {
    zoom,
    x: (container.width - sheet.width * zoom) / 2,
    y: (container.height - sheet.height * zoom) / 2,
  };
}

/**
 * Pinch gesture: given the view when the pinch started, the two-finger midpoint
 * and spread at start and now, return the new view. The sheet point that was
 * under the starting midpoint follows the fingers.
 */
export function pinchView(
  start: View,
  startMid: Point,
  startDist: number,
  mid: Point,
  dist: number,
): View {
  const zoom = clampZoom(start.zoom * (dist / Math.max(1, startDist)));
  const sheetPt = screenToSheet(start, startMid);
  return { zoom, x: mid.x - sheetPt.x * zoom, y: mid.y - sheetPt.y * zoom };
}

/** Zoom as a percentage of real paper size (100% = 96 CSS px per inch). */
export function zoomPercent(zoom: number): number {
  return ((zoom * 72) / 96) * 100;
}
