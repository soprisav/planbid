import { describe, expect, it } from 'vitest';
import { distance, midpoint, polygonArea, polylineLength, snapAngle } from './geometry';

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
