import { describe, expect, it } from 'vitest';
import { hitBody, hitHandle, pickShape, type HitShape } from './hitTest';

const line: HitShape = {
  id: 'line',
  kind: 'length',
  points: [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ],
};
const room: HitShape = {
  id: 'room',
  kind: 'area',
  points: [
    { x: 200, y: 200 },
    { x: 300, y: 200 },
    { x: 300, y: 300 },
    { x: 200, y: 300 },
  ],
};

describe('hitHandle', () => {
  it('finds the closest vertex within tolerance', () => {
    expect(hitHandle(line.points, { x: 98, y: 1 }, 5)).toBe(1);
    expect(hitHandle(line.points, { x: 50, y: 0 }, 5)).toBe(-1);
  });
});

describe('hitBody', () => {
  it('hits near a line, misses far from it', () => {
    expect(hitBody(line, { x: 50, y: 3 }, 5)).toBe(true);
    expect(hitBody(line, { x: 50, y: 10 }, 5)).toBe(false);
    expect(hitBody(line, { x: 110, y: 0 }, 5)).toBe(false);
  });
  it('hits the closing edge and the inside of an area', () => {
    expect(hitBody(room, { x: 200, y: 250 }, 2)).toBe(true); // closing edge
    expect(hitBody(room, { x: 250, y: 250 }, 2)).toBe(true); // inside
    expect(hitBody(room, { x: 350, y: 250 }, 2)).toBe(false);
  });
  it('does not treat an open polyline as closed', () => {
    const open: HitShape = { ...room, kind: 'polyline' };
    expect(hitBody(open, { x: 200, y: 250 }, 2)).toBe(false);
    expect(hitBody(open, { x: 250, y: 250 }, 2)).toBe(false);
  });
});

describe('pickShape', () => {
  it('prefers handles, then lines, then area insides', () => {
    const inner: HitShape = {
      id: 'inner',
      kind: 'length',
      points: [
        { x: 220, y: 250 },
        { x: 280, y: 250 },
      ],
    };
    // The room is drawn on top, but the line inside it should still be pickable.
    expect(pickShape([inner, room], { x: 250, y: 251 }, 3)).toEqual({ id: 'inner', part: 'body' });
    expect(pickShape([inner, room], { x: 250, y: 270 }, 3)).toEqual({ id: 'room', part: 'body' });
    expect(pickShape([inner, room], { x: 300, y: 301 }, 3)).toEqual({
      id: 'room',
      part: 'handle',
      index: 2,
    });
  });
  it('returns null on empty space', () => {
    expect(pickShape([line, room], { x: 500, y: 500 }, 3)).toBeNull();
  });
});
