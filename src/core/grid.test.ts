import { describe, expect, it } from 'vitest';
import { gridLines, gridStepPoints, snapToGrid } from './grid';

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

describe('gridLines', () => {
  const sheet = { width: 100, height: 60 };
  const screen = { width: 1000, height: 1000 };

  it('puts each line exactly where a snapped point is drawn', () => {
    const view = { zoom: 0.65, x: 13.37, y: 7.21 };
    const d = gridLines(sheet, view, screen, 18);
    // x = 36 sheet points -> 36 * 0.65 + 13.37 = 36.77 on screen
    expect(d).toContain('M36.77 7.21V');
    // y = 54 -> 54 * 0.65 + 7.21 = 42.31
    expect(d).toContain(' 42.31H');
  });

  it('draws only the part of the sheet on screen', () => {
    const view = { zoom: 1, x: -50, y: 0 }; // left half of the sheet is off screen
    const d = gridLines(sheet, view, screen, 18);
    expect(d.startsWith('M4.00 ')).toBe(true); // first visible line: x = 54
    expect(d).not.toContain('M-');
  });

  it('is empty when the sheet is off screen', () => {
    expect(gridLines(sheet, { zoom: 1, x: 2000, y: 0 }, screen, 18)).toBe('');
  });
});
