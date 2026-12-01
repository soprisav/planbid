import { describe, expect, it } from 'vitest';
import { cableFootage, formatFeetRoundedUp } from './cable';

// 1/4" = 1'-0": one point of paper is 48/72 real inches.
const QUARTER_INCH = 48 / 72;
// 72 points of paper at 1/4" scale = 4 ft.
const path = [
  { x: 0, y: 0 },
  { x: 72, y: 0 },
  { x: 72, y: 72 },
];

describe('cableFootage', () => {
  it('measures the path at the sheet scale', () => {
    const f = cableFootage(path, QUARTER_INCH, { slackPercent: 0, endAllowanceFt: 0, quantity: 1 });
    expect(f.path).toBeCloseTo(96); // 8 ft
    expect(f.each).toBeCloseTo(96);
    expect(f.total).toBeCloseTo(96);
  });
  it('adds slack to the path, then the end allowance, then multiplies by quantity', () => {
    const f = cableFootage(path, QUARTER_INCH, {
      slackPercent: 10,
      endAllowanceFt: 10,
      quantity: 2,
    });
    // 8 ft × 1.10 = 8.8 ft, + 10 ft = 18.8 ft each, × 2 = 37.6 ft
    expect(f.each / 12).toBeCloseTo(18.8);
    expect(f.total / 12).toBeCloseTo(37.6);
  });
  it('never goes negative on bad inputs', () => {
    const f = cableFootage(path, QUARTER_INCH, {
      slackPercent: -50,
      endAllowanceFt: -5,
      quantity: -1,
    });
    expect(f.each).toBeCloseTo(96);
    expect(f.total).toBe(0);
  });
});

describe('formatFeetRoundedUp', () => {
  it('rounds up to whole feet with separators', () => {
    expect(formatFeetRoundedUp(12 * 41.2)).toBe("42'");
    expect(formatFeetRoundedUp(12 * 40)).toBe("40'");
    expect(formatFeetRoundedUp(12 * 1234.5)).toBe("1,235'");
  });
});
