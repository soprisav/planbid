import { describe, expect, it } from 'vitest';
import {
  cloudPath,
  cloudPolygonPath,
  distanceToRectEdge,
  rectCorners,
  rectFromCorners,
  squareCorner,
  textBounds,
} from './shapes';

describe('rectFromCorners', () => {
  it('normalizes whichever way you drag', () => {
    const r = { x: 10, y: 20, w: 30, h: 40 };
    expect(rectFromCorners({ x: 10, y: 20 }, { x: 40, y: 60 })).toEqual(r);
    expect(rectFromCorners({ x: 40, y: 60 }, { x: 10, y: 20 })).toEqual(r);
    expect(rectFromCorners({ x: 40, y: 20 }, { x: 10, y: 60 })).toEqual(r);
  });
});

describe('squareCorner', () => {
  it('makes a square in the dragged direction, longer side wins', () => {
    expect(squareCorner({ x: 0, y: 0 }, { x: 10, y: 4 })).toEqual({ x: 10, y: 10 });
    expect(squareCorner({ x: 0, y: 0 }, { x: -3, y: 8 })).toEqual({ x: -8, y: 8 });
    expect(squareCorner({ x: 0, y: 0 }, { x: -3, y: -8 })).toEqual({ x: -8, y: -8 });
  });
});

describe('distanceToRectEdge', () => {
  const r = { x: 0, y: 0, w: 100, h: 50 };
  it('is zero on the edge', () => {
    expect(distanceToRectEdge({ x: 50, y: 0 }, r)).toBe(0);
    expect(distanceToRectEdge({ x: 100, y: 25 }, r)).toBe(0);
  });
  it('measures to the nearest edge from inside', () => {
    expect(distanceToRectEdge({ x: 50, y: 10 }, r)).toBe(10);
    expect(distanceToRectEdge({ x: 95, y: 25 }, r)).toBe(5);
  });
  it('measures to the nearest edge or corner from outside', () => {
    expect(distanceToRectEdge({ x: 50, y: -7 }, r)).toBe(7);
    expect(distanceToRectEdge({ x: 103, y: 54 }, r)).toBe(5);
  });
});

describe('cloudPath', () => {
  it('fits a whole number of bumps on each edge and closes', () => {
    // 120 × 60 with 20-point bumps: 6 + 3 + 6 + 3 = 18 arcs.
    const d = cloudPath({ x: 0, y: 0, w: 120, h: 60 }, 20);
    expect(d.startsWith('M 0 0')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    expect(d.match(/A /g)).toHaveLength(18);
    // Every arc on the top edge is a half circle of radius 10 bulging outward (sweep 1).
    expect(d).toContain('A 10 10 0 0 1 20 0');
  });
  it('ends each edge exactly on the corner', () => {
    const d = cloudPath({ x: 5, y: 5, w: 33, h: 17 }, 10);
    for (const c of rectCorners({ x: 5, y: 5, w: 33, h: 17 })) {
      expect(d).toContain(` ${c.x} ${c.y}`);
    }
  });
  it('always puts at least one bump on a short edge', () => {
    const d = cloudPath({ x: 0, y: 0, w: 4, h: 4 }, 20);
    expect(d.match(/A /g)).toHaveLength(4);
  });
});

describe('textBounds', () => {
  it('grows with the longest line and the number of lines', () => {
    const one = textBounds({ x: 0, y: 0 }, 'abcd', 10);
    const two = textBounds({ x: 0, y: 0 }, 'abcd\nabcdefgh', 10);
    expect(two.w).toBeCloseTo(one.w * 2);
    expect(two.h).toBeCloseTo(one.h * 2);
  });
});

describe('cloudPolygonPath', () => {
  const L = [
    { x: 0, y: 0 },
    { x: 40, y: 0 },
    { x: 40, y: 20 },
    { x: 20, y: 20 },
    { x: 20, y: 40 },
    { x: 0, y: 40 },
  ];
  const sweeps = (d: string) => [...d.matchAll(/A \S+ \S+ 0 0 (\d)/g)].map((m) => m[1]);

  it('puts whole bumps on every edge, ending back at the start', () => {
    const d = cloudPolygonPath(L, 10);
    expect(d.startsWith('M 0 0')).toBe(true);
    expect(d.endsWith('A 5 5 0 0 1 0 0 Z')).toBe(true);
    // Edges of 40, 20, 20, 20, 20, 40 at 10 per bump.
    expect(sweeps(d)).toHaveLength(16);
  });

  it('bulges outward whichever way the corners were clicked', () => {
    expect(new Set(sweeps(cloudPolygonPath(L, 10)))).toEqual(new Set(['1']));
    expect(new Set(sweeps(cloudPolygonPath([...L].reverse(), 10)))).toEqual(new Set(['0']));
  });

  it('draws the box cloud as the four-corner case', () => {
    const r = { x: 0, y: 0, w: 120, h: 60 };
    expect(cloudPath(r, 20)).toBe(
      cloudPolygonPath(
        [
          { x: 0, y: 0 },
          { x: 120, y: 0 },
          { x: 120, y: 60 },
          { x: 0, y: 60 },
        ],
        20,
      ),
    );
  });
});
