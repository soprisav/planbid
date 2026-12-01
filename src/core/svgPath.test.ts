import { describe, expect, it } from 'vitest';
import type { Point } from './geometry';
import { cloudPath } from './shapes';
import {
  applyMatrix,
  arcToCubics,
  invertMatrix,
  multiplyMatrix,
  parseSvgPath,
  SvgPathError,
  transformPath,
  type Matrix,
  type PathSeg,
} from './svgPath';

/** Point on a cubic at t. */
function bez(p0: Point, s: Extract<PathSeg, { op: 'C' }>, t: number): Point {
  const u = 1 - t;
  const f = (a: number, b: number, c: number, d: number) =>
    u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  return {
    x: f(p0.x, s.c1.x, s.c2.x, s.to.x),
    y: f(p0.y, s.c1.y, s.c2.y, s.to.y),
  };
}

function end(segs: PathSeg[]): Point {
  const last = segs.filter((s) => s.op !== 'Z').at(-1)!;
  return (last as { to: Point }).to;
}

describe('parseSvgPath', () => {
  it('turns relative and shorthand commands into absolute lines', () => {
    expect(parseSvgPath('m10 10 h5 v5 H10 l-2 -2 z')).toEqual([
      { op: 'M', to: { x: 10, y: 10 } },
      { op: 'L', to: { x: 15, y: 10 } },
      { op: 'L', to: { x: 15, y: 15 } },
      { op: 'L', to: { x: 10, y: 15 } },
      { op: 'L', to: { x: 8, y: 13 } },
      { op: 'Z' },
    ]);
  });

  it('treats extra pairs after a move as lines', () => {
    expect(parseSvgPath('M0 0 10 0 10 10')).toEqual([
      { op: 'M', to: { x: 0, y: 0 } },
      { op: 'L', to: { x: 10, y: 0 } },
      { op: 'L', to: { x: 10, y: 10 } },
    ]);
  });

  it('reads compact numbers like "1.5.5" and "-1-2"', () => {
    expect(parseSvgPath('M1.5.5L-1-2')).toEqual([
      { op: 'M', to: { x: 1.5, y: 0.5 } },
      { op: 'L', to: { x: -1, y: -2 } },
    ]);
  });

  it('mirrors the control point for smooth curves', () => {
    const segs = parseSvgPath('M0 0 C0 10 10 10 10 0 S20 -10 20 0');
    expect(segs[2]).toEqual({
      op: 'C',
      c1: { x: 10, y: -10 },
      c2: { x: 20, y: -10 },
      to: { x: 20, y: 0 },
    });
  });

  it('turns a quadratic into an equivalent cubic', () => {
    const [, c] = parseSvgPath('M0 0 Q 10 20 20 0');
    if (c.op !== 'C') throw new Error('expected a curve');
    expect(c.c1.x).toBeCloseTo(20 / 3);
    expect(c.c1.y).toBeCloseTo(40 / 3);
    expect(c.c2.x).toBeCloseTo(40 / 3);
    expect(c.c2.y).toBeCloseTo(40 / 3);
    expect(c.to).toEqual({ x: 20, y: 0 });
  });

  it('reads arc flags written without spaces', () => {
    const a = parseSvgPath('M0 0 a5 5 0 01 10 0');
    const b = parseSvgPath('M0 0 a5 5 0 0 1 10 0');
    expect(a).toEqual(b);
  });

  it('rejects broken path data', () => {
    expect(() => parseSvgPath('M0')).toThrow(SvgPathError);
    expect(() => parseSvgPath('10 10')).toThrow(SvgPathError);
    expect(() => parseSvgPath('M0 0 X5 5')).toThrow(SvgPathError);
    expect(() => parseSvgPath('M0 0 A5 5 0 2 1 10 0')).toThrow(SvgPathError);
  });

  it('parses every cloud the app draws', () => {
    const segs = parseSvgPath(cloudPath({ x: 0, y: 0, w: 100, h: 40 }, 14));
    expect(segs[0]).toEqual({ op: 'M', to: { x: 0, y: 0 } });
    expect(segs.at(-1)).toEqual({ op: 'Z' });
    expect(end(segs).x).toBeCloseTo(0);
    expect(end(segs).y).toBeCloseTo(0);
  });
});

describe('arcToCubics', () => {
  it('draws a half circle that stays on the circle', () => {
    // From (0,0) to (20,0), radius 10, sweep 1: bulges to y = -10 in y-down space.
    const from = { x: 0, y: 0 };
    const segs = arcToCubics(from, { x: 20, y: 0 }, 10, 10, 0, false, true);
    expect(segs).toHaveLength(2);
    let p = from;
    for (const s of segs) {
      if (s.op !== 'C') throw new Error('expected curves');
      for (const t of [0.25, 0.5, 0.75]) {
        const q = bez(p, s, t);
        expect(Math.hypot(q.x - 10, q.y)).toBeCloseTo(10, 1);
      }
      p = s.to;
    }
    expect(p).toEqual({ x: 20, y: 0 });
    const mid = segs[0].op === 'C' ? segs[0].to : null;
    expect(mid!.x).toBeCloseTo(10);
    expect(mid!.y).toBeCloseTo(-10);
  });

  it('bulges the other way with the opposite sweep', () => {
    const segs = arcToCubics({ x: 0, y: 0 }, { x: 20, y: 0 }, 10, 10, 0, false, false);
    const mid = segs[0].op === 'C' ? segs[0].to : null;
    expect(mid!.y).toBeCloseTo(10);
  });

  it('grows radii that are too small to reach the end point', () => {
    const segs = arcToCubics({ x: 0, y: 0 }, { x: 20, y: 0 }, 1, 1, 0, false, true);
    expect(end(segs)).toEqual({ x: 20, y: 0 });
    const mid = segs[0].op === 'C' ? segs[0].to : null;
    expect(mid!.y).toBeCloseTo(-10);
  });

  it('uses the large arc when asked', () => {
    // Quarter of a circle vs. the other three quarters.
    const small = arcToCubics({ x: 10, y: 0 }, { x: 0, y: 10 }, 10, 10, 0, false, true);
    const large = arcToCubics({ x: 10, y: 0 }, { x: 0, y: 10 }, 10, 10, 0, true, false);
    expect(small).toHaveLength(1);
    expect(large).toHaveLength(3);
  });

  it('draws a straight line when a radius is zero, and nothing for a zero-length arc', () => {
    expect(arcToCubics({ x: 0, y: 0 }, { x: 5, y: 5 }, 0, 4, 0, false, true)).toEqual([
      { op: 'L', to: { x: 5, y: 5 } },
    ]);
    expect(arcToCubics({ x: 1, y: 1 }, { x: 1, y: 1 }, 4, 4, 0, false, true)).toEqual([]);
  });
});

describe('matrices', () => {
  const m: Matrix = [0, -1, 1, 0, 100, 200]; // 90° turn plus a shift
  it('inverts', () => {
    const p = { x: 3, y: 7 };
    const back = applyMatrix(invertMatrix(m), applyMatrix(m, p));
    expect(back.x).toBeCloseTo(3);
    expect(back.y).toBeCloseTo(7);
  });

  it('multiplies in order: first m, then n', () => {
    const n: Matrix = [2, 0, 0, 2, 0, 0];
    const p = { x: 1, y: 2 };
    expect(applyMatrix(multiplyMatrix(m, n), p)).toEqual(applyMatrix(n, applyMatrix(m, p)));
  });

  it('moves every point of a path', () => {
    const segs = transformPath(parseSvgPath('M0 0 C1 0 2 0 3 0 Z'), [1, 0, 0, 1, 10, 20]);
    expect(segs).toEqual([
      { op: 'M', to: { x: 10, y: 20 } },
      { op: 'C', c1: { x: 11, y: 20 }, c2: { x: 12, y: 20 }, to: { x: 13, y: 20 } },
      { op: 'Z' },
    ]);
  });
});
