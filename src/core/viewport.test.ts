import { describe, expect, it } from 'vitest';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  fitView,
  pinchView,
  screenToSheet,
  sheetToScreen,
  zoomAt,
  type View,
} from './viewport';

const view: View = { zoom: 2, x: 100, y: 50 };

describe('sheet/screen conversion', () => {
  it('round-trips', () => {
    const p = { x: 123.4, y: 567.8 };
    const back = screenToSheet(view, sheetToScreen(view, p));
    expect(back.x).toBeCloseTo(p.x);
    expect(back.y).toBeCloseTo(p.y);
  });
});

describe('zoomAt', () => {
  it('keeps the anchor point fixed on screen', () => {
    const anchor = { x: 400, y: 300 };
    const before = screenToSheet(view, anchor);
    const next = zoomAt(view, 1.5, anchor);
    const after = sheetToScreen(next, before);
    expect(next.zoom).toBeCloseTo(3);
    expect(after.x).toBeCloseTo(anchor.x);
    expect(after.y).toBeCloseTo(anchor.y);
  });
  it('clamps to limits', () => {
    expect(zoomAt(view, 1e9, { x: 0, y: 0 }).zoom).toBe(MAX_ZOOM);
    expect(zoomAt(view, 1e-9, { x: 0, y: 0 }).zoom).toBe(MIN_ZOOM);
  });
});

describe('fitView', () => {
  it('fits an E-size sheet (36x48 in) in a landscape window, centered', () => {
    const sheet = { width: 48 * 72, height: 36 * 72 };
    const v = fitView(sheet, { width: 1200, height: 800 }, 0);
    expect(v.zoom).toBeCloseTo(Math.min(1200 / 3456, 800 / 2592));
    // Centered horizontally and vertically.
    expect(v.x * 2 + sheet.width * v.zoom).toBeCloseTo(1200);
    expect(v.y * 2 + sheet.height * v.zoom).toBeCloseTo(800);
  });
});

describe('pinchView', () => {
  it('doubling finger spread doubles zoom around the midpoint', () => {
    const mid = { x: 300, y: 300 };
    const next = pinchView(view, mid, 100, mid, 200);
    expect(next.zoom).toBeCloseTo(4);
    const p = screenToSheet(view, mid);
    const s = sheetToScreen(next, p);
    expect(s.x).toBeCloseTo(mid.x);
    expect(s.y).toBeCloseTo(mid.y);
  });
  it('moving fingers without spreading pans', () => {
    const next = pinchView(view, { x: 0, y: 0 }, 100, { x: 10, y: 20 }, 100);
    expect(next).toEqual({ zoom: 2, x: 110, y: 70 });
  });
});
