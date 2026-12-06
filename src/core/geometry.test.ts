import { describe, expect, it } from 'vitest';
import {
  distance,
  distanceToPolyline,
  distanceToSegment,
  simplifyPath,
  midpoint,
  pointInPolygon,
  polygonArea,
  polygonCentroid,
  polygonPerimeter,
  polylineLength,
  polylineMidpoint,
  snapAngle,
} from './geometry';

describe('distance', () => {
  it('computes a 3-4-5 triangle', () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });
  it('is zero for identical points', () => {
    expect(distance({ x: 2, y: 2 }, { x: 2, y: 2 })).toBe(0);
  });
});

describe('polylineLength', () => {
  it('sums segments', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ];
    expect(polylineLength(pts)).toBe(20);
  });
  it('is zero for fewer than two points', () => {
    expect(polylineLength([])).toBe(0);
    expect(polylineLength([{ x: 1, y: 1 }])).toBe(0);
  });
});

describe('polygonArea', () => {
  const square = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
  ];
  it('computes a square', () => {
    expect(polygonArea(square)).toBe(100);
  });
  it('is positive regardless of winding order', () => {
    expect(polygonArea([...square].reverse())).toBe(100);
  });
  it('handles an L-shaped (concave) room', () => {
    const l = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 10 },
      { x: 10, y: 10 },
      { x: 10, y: 20 },
      { x: 0, y: 20 },
    ];
    expect(polygonArea(l)).toBe(300);
  });
  it('is zero for fewer than three points', () => {
    expect(polygonArea(square.slice(0, 2))).toBe(0);
  });
});

describe('midpoint', () => {
  it('averages coordinates', () => {
    expect(midpoint({ x: 0, y: 0 }, { x: 4, y: -2 })).toEqual({ x: 2, y: -1 });
  });
});

describe('snapAngle', () => {
  const o = { x: 0, y: 0 };
  it('snaps a nearly horizontal line to horizontal, keeping length', () => {
    const p = snapAngle(o, { x: 100, y: 5 });
    expect(p.y).toBeCloseTo(0);
    expect(p.x).toBeCloseTo(Math.hypot(100, 5));
  });
  it('snaps to 45 degrees', () => {
    const p = snapAngle(o, { x: 100, y: 90 });
    expect(p.x).toBeCloseTo(p.y);
  });
  it('snaps to vertical', () => {
    const p = snapAngle(o, { x: 3, y: -100 });
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeLessThan(0);
  });
});

describe('polygonPerimeter', () => {
  it('includes the closing edge', () => {
    const sq = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    expect(polygonPerimeter(sq)).toBe(40);
  });
});

describe('polylineMidpoint', () => {
  it('finds the point halfway along the path, not the middle vertex', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 10 },
    ];
    expect(polylineMidpoint(pts)).toEqual({ x: 20, y: 0 });
  });
});

describe('polygonCentroid', () => {
  it('finds the center of a rectangle', () => {
    const c = polygonCentroid([
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 10 },
      { x: 0, y: 10 },
    ]);
    expect(c.x).toBeCloseTo(10);
    expect(c.y).toBeCloseTo(5);
  });
  it('averages vertices for a degenerate shape', () => {
    expect(
      polygonCentroid([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 20, y: 0 },
      ]),
    ).toEqual({ x: 10, y: 0 });
  });
});

describe('distanceToSegment', () => {
  const a = { x: 0, y: 0 };
  const b = { x: 10, y: 0 };
  it('measures perpendicular distance inside the segment', () => {
    expect(distanceToSegment({ x: 5, y: 3 }, a, b)).toBe(3);
  });
  it('measures to the nearest endpoint outside the segment', () => {
    expect(distanceToSegment({ x: 13, y: 4 }, a, b)).toBe(5);
  });
});

describe('pointInPolygon', () => {
  const l = [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 10 },
    { x: 10, y: 10 },
    { x: 10, y: 20 },
    { x: 0, y: 20 },
  ];
  it('handles concave shapes', () => {
    expect(pointInPolygon({ x: 5, y: 15 }, l)).toBe(true);
    expect(pointInPolygon({ x: 15, y: 15 }, l)).toBe(false);
  });
});

describe('freehand helpers', () => {
  it('measures distance to the nearest segment of a polyline', () => {
    const path = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ];
    expect(distanceToPolyline({ x: 5, y: 3 }, path)).toBeCloseTo(3);
    expect(distanceToPolyline({ x: 13, y: 8 }, path)).toBeCloseTo(3);
    expect(distanceToPolyline({ x: 1, y: 1 }, [{ x: 1, y: 4 }])).toBeCloseTo(3);
  });

  it('thins a path without moving it more than the tolerance', () => {
    // A nearly straight run of 50 points, then a sharp corner.
    const raw = [
      ...Array.from({ length: 50 }, (_, i) => ({ x: i, y: (i % 2) * 0.1 })),
      { x: 49, y: 30 },
    ];
    const thin = simplifyPath(raw, 0.5);
    expect(thin.length).toBeLessThan(6);
    expect(thin[0]).toEqual(raw[0]);
    expect(thin.at(-1)).toEqual(raw.at(-1));
    for (const p of raw) expect(distanceToPolyline(p, thin)).toBeLessThanOrEqual(0.5);
  });
});
