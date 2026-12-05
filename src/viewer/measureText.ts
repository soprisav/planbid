/**
 * Width of one line of text as the browser draws it, in the same units as
 * `size` (sheet points on the overlay). Measured once per font and text on a
 * shared canvas, then cached: device labels repeat a lot (C, W, SPK-01…).
 */

const MEASURE_SIZE = 100; // measure big and scale down, so small sizes don't round
const cache = new Map<string, number>();
let ctx: CanvasRenderingContext2D | null | undefined;

export function textWidth(text: string, size: number, fontFamily: string, bold = false): number {
  const font = `${bold ? 'bold ' : ''}${MEASURE_SIZE}px ${fontFamily}`;
  const key = `${font}|${text}`;
  let w = cache.get(key);
  if (w === undefined) {
    if (ctx === undefined) ctx = document.createElement('canvas').getContext('2d');
    if (ctx) {
      ctx.font = font;
      w = ctx.measureText(text).width;
    } else {
      w = text.length * MEASURE_SIZE * 0.6; // no canvas: a rough, generous guess
    }
    if (cache.size > 5000) cache.clear();
    cache.set(key, w);
  }
  return (w * size) / MEASURE_SIZE;
}
