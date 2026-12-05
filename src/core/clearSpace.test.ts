import { describe, expect, it } from 'vitest';
import { findClashes, planTextQuad, quadOverlapsRect, type PlanText } from './clearSpace';

/** Upright PDF text as PDF.js gives it after the viewport transform (y down). */
const upright = (x: number, y: number, size: number) => [size, 0, 0, -size, x, y];

function text(str: string, m: number[], width: number): PlanText {
  return { str, quad: planTextQuad(m, width) };
}

describe('planTextQuad', () => {
  it('covers upright text from below the baseline to the cap height', () => {
    const q = planTextQuad(upright(100, 200, 10), 40);
    const xs = q.map((p) => p.x);
    const ys = q.map((p) => p.y);
    expect(Math.min(...xs)).toBeCloseTo(100);
    expect(Math.max(...xs)).toBeCloseTo(140);
    expect(Math.min(...ys)).toBeCloseTo(200 - 7.2); // cap height above the baseline
    expect(Math.max(...ys)).toBeCloseTo(200 + 2); // descenders below it
  });

  it('turns with text that reads up the page (rotated 90°)', () => {
    // Baseline runs up the sheet (−y); the text's "up" points left (−x).
    const q = planTextQuad([0, -10, -10, 0, 100, 200], 40);
    const xs = q.map((p) => p.x);
    const ys = q.map((p) => p.y);
    expect(Math.min(...ys)).toBeCloseTo(160);
    expect(Math.max(...ys)).toBeCloseTo(200);
    expect(Math.min(...xs)).toBeCloseTo(100 - 7.2);
    expect(Math.max(...xs)).toBeCloseTo(100 + 2);
  });
});

describe('quadOverlapsRect', () => {
  const box = { x: 0, y: 0, w: 10, h: 10 };
  const square = (x: number, y: number, s: number) => [
    { x, y },
    { x: x + s, y },
    { x: x + s, y: y + s },
    { x, y: y + s },
  ];

  it('finds overlaps and misses gaps', () => {
    expect(quadOverlapsRect(square(5, 5, 10), box)).toBe(true);
    expect(quadOverlapsRect(square(11, 0, 5), box)).toBe(false);
    expect(quadOverlapsRect(square(-20, -20, 50), box)).toBe(true); // box fully inside
  });

  it('ignores a touch thinner than the tolerance', () => {
    expect(quadOverlapsRect(square(9.8, 0, 5), box, 0.5)).toBe(false);
    expect(quadOverlapsRect(square(9, 0, 5), box, 0.5)).toBe(true);
  });

  it('uses the diagonal edges of turned text, not just its bounding box', () => {
    // A diamond whose bounding box overlaps the box's corner but whose edge doesn't.
    const diamond = [
      { x: 14, y: 9 },
      { x: 19, y: 14 },
      { x: 14, y: 19 },
      { x: 9, y: 14 },
    ];
    expect(quadOverlapsRect(diamond, box)).toBe(false);
  });
});

describe('findClashes', () => {
  const dims = text(`12'-6"`, upright(100, 100, 8), 24);
  const room = text('BEDROOM 2', upright(400, 300, 10), 60);

  it('lists each device whose labels cover plan text, once, with what they cover', () => {
    const clashes = findClashes(
      [
        { deviceId: 'a', text: 'C', box: { x: 110, y: 92, w: 6, h: 9 } }, // on the dimension
        { deviceId: 'a', text: 'SPK-01', box: { x: 95, y: 96, w: 30, h: 8 } }, // same text again
        { deviceId: 'b', text: 'W', box: { x: 200, y: 200, w: 6, h: 9 } }, // clear
        { deviceId: 'c', text: 'TP-01', box: { x: 380, y: 290, w: 30, h: 8 } }, // on the room name
      ],
      [dims, room],
    );
    expect(clashes).toEqual([
      { deviceId: 'a', labels: ['C', 'SPK-01'], covered: [`12'-6"`] },
      { deviceId: 'c', labels: ['TP-01'], covered: ['BEDROOM 2'] },
    ]);
  });

  it('finds text that spans several grid cells', () => {
    const long = text('GENERAL NOTE', upright(10, 500, 10), 400);
    const clashes = findClashes(
      [{ deviceId: 'a', text: 'C', box: { x: 380, y: 494, w: 6, h: 9 } }],
      [long],
    );
    expect(clashes.map((c) => c.deviceId)).toEqual(['a']);
  });

  it('returns nothing with no plan text', () => {
    expect(
      findClashes([{ deviceId: 'a', text: 'C', box: { x: 0, y: 0, w: 5, h: 5 } }], []),
    ).toEqual([]);
  });
});
