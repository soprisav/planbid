/**
 * Rendering strategy for big sheets (see CLAUDE.md "Rendering"):
 *
 * 1. BASE: the whole sheet, rendered once at a capped resolution. While you
 *    pan or pinch, it is just stretched with CSS, so gestures stay smooth.
 * 2. DETAIL: once you stop moving, only the visible part of the sheet is
 *    re-rendered at full screen sharpness and laid over the base.
 *
 * Canvas sizes stay well under iPad Safari's per-canvas memory limit.
 */

import type { PDFPageProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { View } from '../core/viewport';

/** Longest side and total pixel caps for the base image. */
const BASE_MAX_SIDE = 4096;
const BASE_MAX_PIXELS = 12_000_000;

export interface RenderHandle<T> {
  promise: Promise<T>;
  cancel: () => void;
}

function run(
  page: PDFPageProxy,
  canvas: HTMLCanvasElement,
  viewport: ReturnType<PDFPageProxy['getViewport']>,
) {
  const task: RenderTask = page.render({ canvas, viewport });
  return task;
}

export interface BaseRender {
  canvas: HTMLCanvasElement;
  /** Canvas pixels per sheet point. */
  scale: number;
}

export function baseScaleFor(width: number, height: number): number {
  return Math.min(
    BASE_MAX_SIDE / Math.max(width, height),
    Math.sqrt(BASE_MAX_PIXELS / (width * height)),
  );
}

export function renderBase(page: PDFPageProxy): RenderHandle<BaseRender> {
  const vp1 = page.getViewport({ scale: 1 });
  const scale = baseScaleFor(vp1.width, vp1.height);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const task = run(page, canvas, viewport);
  return {
    promise: task.promise.then(() => ({ canvas, scale })),
    cancel: () => task.cancel(),
  };
}

export interface DetailRender {
  canvas: HTMLCanvasElement;
  /** The view this was rendered for; used to reposition it as the view changes. */
  view: View;
}

/** Render exactly what is visible in a `width`×`height` CSS-pixel window. */
export function renderDetail(
  page: PDFPageProxy,
  view: View,
  width: number,
  height: number,
  dpr: number,
): RenderHandle<DetailRender> {
  const viewport = page.getViewport({
    scale: view.zoom * dpr,
    offsetX: view.x * dpr,
    offsetY: view.y * dpr,
  });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * dpr);
  canvas.height = Math.ceil(height * dpr);
  const task = run(page, canvas, viewport);
  return {
    promise: task.promise.then(() => ({ canvas, view: { ...view } })),
    cancel: () => task.cancel(),
  };
}

export function renderThumbnail(
  page: PDFPageProxy,
  maxWidthPx: number,
): RenderHandle<HTMLCanvasElement> {
  const vp1 = page.getViewport({ scale: 1 });
  const scale = maxWidthPx / Math.max(vp1.width, vp1.height);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const task = run(page, canvas, viewport);
  return { promise: task.promise.then(() => canvas), cancel: () => task.cancel() };
}

/** Free a canvas's memory right away (Safari is slow to do this on its own). */
export function releaseCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  if (canvas) {
    canvas.width = 0;
    canvas.height = 0;
  }
}
