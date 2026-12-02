import { describe, expect, it } from 'vitest';
import { gridStepPoints, snapToGrid } from './grid';

describe('gridStepPoints', () => {
  it('turns a real grid size into sheet points', () => {
    // 1/4" = 1'-0": 1 point = 1/72 in of paper = 48/72 real inches.
    expect(gridStepPoints(12, 48 / 72)).toBeCloseTo(18);
    expect(gridStepPoints(6, 48 / 72)).toBeCloseTo(9);
  });

  it('is null without a scale', () => {
    expect(gridStepPoints(12, undefined)).toBeNull();
    expect(gridStepPoints(12, 0)).toBeNull();
  });
});

describe('snapToGrid', () => {
  it('moves a point to the nearest crossing', () => {
    expect(snapToGrid({ x: 26, y: 10 }, 18)).toEqual({ x: 18, y: 18 });
    expect(snapToGrid({ x: 28, y: 8 }, 18)).toEqual({ x: 36, y: 0 });
  });

  it('leaves a point on the grid where it is', () => {
    expect(snapToGrid({ x: 36, y: 54 }, 18)).toEqual({ x: 36, y: 54 });
  });
});
