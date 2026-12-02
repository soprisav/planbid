/**
 * Magnifier shown while dragging a point. It sits above the pointer (so a
 * finger never covers it) and shows the sheet at 3× the current zoom, with
 * the shape being edited and a crosshair on the exact spot.
 */

import { useEffect, useRef } from 'react';
import type { Point } from '../core/geometry';
import type { View } from '../core/viewport';
import type { Loupe as LoupeState } from '../store/uiStore';
import { rasters } from './rasterRegistry';

const SIZE = 132; // CSS px
const MAGNIFY = 3;
const GAP = 36; // space between the finger and the loupe

export function Loupe({ loupe, view, color }: { loupe: LoupeState; view: View; color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  // Size the canvas once. Resizing it on every move made a fresh canvas each time,
  // which made dragging a point laggy on iPad.
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = SIZE * dpr;
    canvas.height = SIZE * dpr;
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = canvas.width / SIZE;
    const g = canvas.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, SIZE, SIZE);

    const zoom = view.zoom * MAGNIFY; // loupe CSS px per sheet point
    const half = SIZE / 2 / zoom; // half the loupe's width, in sheet points
    const p = loupe.sheet;
    g.imageSmoothingEnabled = true;

    // Prefer the sharp "detail" image when it covers this spot; fall back to the base image.
    const d = rasters.detail;
    let drawn = false;
    if (d) {
      const k = d.view.zoom * rasters.dpr; // detail px per sheet point
      const cx = (p.x * d.view.zoom + d.view.x) * rasters.dpr;
      const cy = (p.y * d.view.zoom + d.view.y) * rasters.dpr;
      if (cx > 0 && cy > 0 && cx < d.canvas.width && cy < d.canvas.height) {
        g.drawImage(
          d.canvas,
          cx - half * k,
          cy - half * k,
          2 * half * k,
          2 * half * k,
          0,
          0,
          SIZE,
          SIZE,
        );
        drawn = true;
      }
    }
    const b = rasters.base;
    if (!drawn && b) {
      const k = b.scale;
      g.drawImage(
        b.canvas,
        (p.x - half) * k,
        (p.y - half) * k,
        2 * half * k,
        2 * half * k,
        0,
        0,
        SIZE,
        SIZE,
      );
    }

    // The shape being edited, in loupe coordinates.
    const toLoupe = (q: Point) => ({
      x: (q.x - p.x) * zoom + SIZE / 2,
      y: (q.y - p.y) * zoom + SIZE / 2,
    });
    if (loupe.points.length > 1) {
      g.strokeStyle = color;
      g.lineWidth = 2;
      g.beginPath();
      loupe.points.forEach((q, i) => {
        const s = toLoupe(q);
        if (i === 0) g.moveTo(s.x, s.y);
        else g.lineTo(s.x, s.y);
      });
      if (loupe.closed) g.closePath();
      g.stroke();
    }

    // Crosshair on the exact point.
    g.strokeStyle = color;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(SIZE / 2, SIZE / 2 - 14);
    g.lineTo(SIZE / 2, SIZE / 2 + 14);
    g.moveTo(SIZE / 2 - 14, SIZE / 2);
    g.lineTo(SIZE / 2 + 14, SIZE / 2);
    g.stroke();
  }, [loupe, view, color]);

  // Above the pointer, or below it near the top edge.
  const above = loupe.screen.y - GAP - SIZE >= 0;
  const style = {
    left: loupe.screen.x - SIZE / 2,
    top: above ? loupe.screen.y - GAP - SIZE : loupe.screen.y + GAP,
    width: SIZE,
    height: SIZE,
    borderColor: color,
  };
  return <canvas ref={ref} className="loupe" style={style} aria-hidden="true" />;
}
