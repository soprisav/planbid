import { describe, expect, it } from 'vitest';
import {
  constrainMarkupEnd,
  createTextMarkup,
  createTwoPointMarkup,
  fixedPointForHandle,
  hitMarkup,
  isMeaningful,
  markupHandles,
  markupStyle,
  pickMarkup,
  reshapeMarkup,
  translateMarkup,
} from './markup';
import type { Markup } from './types';

const red = markupStyle('line', '#f00', 1);
const line = createTwoPointMarkup('line', 's1', { x: 0, y: 0 }, { x: 100, y: 0 }, red);
const box = createTwoPointMarkup('rect', 's1', { x: 100, y: 100 }, { x: 0, y: 0 }, red);
const cloud = createTwoPointMarkup('cloud', 's1', { x: 0, y: 0 }, { x: 200, y: 100 }, red);
const hl = createTwoPointMarkup(
  'highlight',
  's1',
  { x: 0, y: 0 },
  { x: 50, y: 20 },
  markupStyle('highlight', '#ff0', 1),
);
const note = createTextMarkup('s1', { x: 10, y: 10 }, 'Relocate rack', 12, '#000');

describe('creating markups', () => {
  it('stores boxes normalized', () => {
    expect(box.kind === 'rect' && box.rect).toEqual({ x: 0, y: 0, w: 100, h: 100 });
  });
  it('makes highlights see-through and fill-only', () => {
    expect(hl.style).toMatchObject({ fill: '#ff0', strokeWidth: 0 });
    expect(hl.style.opacity).toBeLessThan(1);
  });
  it('ignores accidental tiny shapes', () => {
    expect(isMeaningful('rect', { x: 0, y: 0 }, { x: 50, y: 0.2 }, 1)).toBe(false);
    expect(isMeaningful('line', { x: 0, y: 0 }, { x: 0, y: 5 }, 1)).toBe(true);
  });
  it('Shift snaps lines to 45° and boxes to squares', () => {
    const snapped = constrainMarkupEnd('arrow', { x: 0, y: 0 }, { x: 10, y: 1 }, true);
    expect(snapped.y).toBeCloseTo(0);
    expect(constrainMarkupEnd('cloud', { x: 0, y: 0 }, { x: 10, y: 4 }, true)).toEqual({
      x: 10,
      y: 10,
    });
    expect(constrainMarkupEnd('cloud', { x: 0, y: 0 }, { x: 10, y: 4 }, false)).toEqual({
      x: 10,
      y: 4,
    });
  });
});

describe('hitMarkup', () => {
  it('picks lines near the line only', () => {
    expect(hitMarkup(line, { x: 50, y: 3 }, 4)).toBe(true);
    expect(hitMarkup(line, { x: 50, y: 10 }, 4)).toBe(false);
  });
  it('picks boxes and clouds by their outline, not their middle', () => {
    expect(hitMarkup(box, { x: 100, y: 50 }, 4)).toBe(true);
    expect(hitMarkup(box, { x: 50, y: 50 }, 4)).toBe(false);
    expect(hitMarkup(cloud, { x: 100, y: -5 }, 4)).toBe(true); // on a bump
    expect(hitMarkup(cloud, { x: 100, y: 50 }, 4)).toBe(false);
  });
  it('picks highlights and text anywhere inside', () => {
    expect(hitMarkup(hl, { x: 25, y: 10 }, 4)).toBe(true);
    expect(hitMarkup(note, { x: 30, y: 15 }, 4)).toBe(true);
    expect(hitMarkup(note, { x: 30, y: 60 }, 4)).toBe(false);
  });
  it('prefers the top-most markup', () => {
    const top = translateMarkup(hl, 0, 0);
    expect(pickMarkup([hl, { ...top, id: 'top' } as Markup], { x: 5, y: 5 }, 2)?.id).toBe('top');
    expect(pickMarkup([hl], { x: 500, y: 500 }, 2)).toBeNull();
  });
});

describe('moving and reshaping', () => {
  it('moves every kind', () => {
    const moved = [line, box, note].map((m) => translateMarkup(m, 5, -5));
    expect(moved[0].kind === 'line' && moved[0].points[1]).toEqual({ x: 105, y: -5 });
    expect(moved[1].kind === 'rect' && moved[1].rect).toMatchObject({ x: 5, y: -5 });
    expect(moved[2].kind === 'text' && moved[2].position).toEqual({ x: 15, y: 5 });
  });
  it('has dots at line ends and box corners, none on text', () => {
    expect(markupHandles(line)).toHaveLength(2);
    expect(markupHandles(box)).toHaveLength(4);
    expect(markupHandles(note)).toHaveLength(0);
  });
  it('reshapes a box from the dragged corner, holding the opposite one', () => {
    // Drag the bottom-right corner (index 2) of the 0,0–100,100 box.
    const fixed = fixedPointForHandle(box, 2)!;
    expect(fixed).toEqual({ x: 0, y: 0 });
    const r = reshapeMarkup(box, 2, { x: 150, y: 80 }, fixed);
    expect(r.kind === 'rect' && r.rect).toEqual({ x: 0, y: 0, w: 150, h: 80 });
    // Dragging past the fixed corner flips the box instead of breaking it.
    const flipped = reshapeMarkup(box, 2, { x: -20, y: -10 }, fixed);
    expect(flipped.kind === 'rect' && flipped.rect).toEqual({ x: -20, y: -10, w: 20, h: 10 });
  });
  it('reshapes a line from either end', () => {
    const fixed = fixedPointForHandle(line, 0)!;
    const r = reshapeMarkup(line, 0, { x: 0, y: 50 }, fixed);
    expect(r.kind === 'line' && r.points).toEqual([
      { x: 0, y: 50 },
      { x: 100, y: 0 },
    ]);
  });
});
