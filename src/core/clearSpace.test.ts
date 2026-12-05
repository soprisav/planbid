import { describe, expect, it } from 'vitest';
import {
  findClashes,
  planTextQuad,
  quadOverlapsRect,
  type LabelBox,
  type PlanText,
  type SymbolBody,
} from './clearSpace';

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
  const letter = (deviceId: string, t: string, x: number, y: number, w = 6): LabelBox => ({
    deviceId,
    kind: 'letter',
    text: t,
    box: { x, y, w, h: 9 },
  });
  const tag = (deviceId: string, t: string, x: number, y: number, w = 30): LabelBox => ({
    deviceId,
    kind: 'tag',
    text: t,
    box: { x, y, w, h: 8 },
  });
  const tile = (deviceId: string, x: number, y: number, round = false): SymbolBody => ({
    deviceId,
    box: { x: x - 9, y: y - 9, w: 18, h: 18 },
    round,
  });

  it('lists each device whose labels cover plan text, once, with what they cover', () => {
    const clashes = findClashes(
      [
        letter('a', 'C', 110, 92), // on the dimension
        tag('a', 'SPK-01', 95, 96), // same text again
        letter('b', 'W', 200, 200), // clear
        tag('c', 'TP-01', 380, 290), // on the room name
      ],
      [dims, room],
    );
    expect(clashes).toEqual([
      { deviceId: 'a', labels: ['C', 'SPK-01'], covered: [`12'-6"`], repeats: [], overlaps: [] },
      { deviceId: 'c', labels: ['TP-01'], covered: ['BEDROOM 2'], repeats: [], overlaps: [] },
    ]);
  });

  it('calls out a letter that repeats the plan tag it sits on', () => {
    const windowTag = text('110B', upright(300, 300, 8), 18);
    const [c] = findClashes([letter('a', '110 b', 302, 292, 16)], [windowTag]);
    expect(c).toMatchObject({ labels: [], covered: [], repeats: ['110 b'] });
  });

  it('finds tags running into each other, listed once', () => {
    const clashes = findClashes(
      [tag('shs', 'SHS-03', 100, 100), tag('shb', 'SHB-01', 120, 101)],
      [],
    );
    expect(clashes).toEqual([
      {
        deviceId: 'shs',
        labels: [],
        covered: [],
        repeats: [],
        overlaps: [
          {
            otherId: 'shb',
            mine: { kind: 'tag', text: 'SHS-03' },
            theirs: { kind: 'tag', text: 'SHB-01' },
          },
        ],
      },
    ]);
  });

  it("finds a tag hidden under another device's symbol, and stacked symbols", () => {
    const clashes = findClashes(
      [tag('tv', 'TV-08', 190, 200), tag('lift', 'LIFT-01', 400, 400)],
      [],
      [tile('tv', 205, 185), tile('lift', 210, 200), tile('far', 600, 600)],
    );
    const byId = Object.fromEntries(clashes.map((c) => [c.deviceId, c.overlaps]));
    expect(byId.tv).toEqual([
      { otherId: 'lift', mine: { kind: 'tag', text: 'TV-08' }, theirs: { kind: 'symbol' } },
      { otherId: 'lift', mine: { kind: 'symbol' }, theirs: { kind: 'symbol' } },
    ]);
    expect(byId.lift).toBeUndefined(); // its tag is clear; the pair is listed on TV-08
    expect(byId.far).toBeUndefined();
  });

  it("doesn't flag a label near a round symbol's empty corner", () => {
    // The label sits in the corner of the round symbol's square, outside the circle.
    const clashes = findClashes([letter('a', 'C', 107, 107)], [], [tile('b', 100, 100, true)]);
    expect(clashes).toEqual([]);
  });

  it('finds text that spans several grid cells', () => {
    const long = text('GENERAL NOTE', upright(10, 500, 10), 400);
    const clashes = findClashes([letter('a', 'C', 380, 494)], [long]);
    expect(clashes.map((c) => c.deviceId)).toEqual(['a']);
  });

  it('returns nothing when nothing touches', () => {
    expect(findClashes([letter('a', 'C', 0, 0)], [], [tile('a', 20, 20)])).toEqual([]);
  });
});
