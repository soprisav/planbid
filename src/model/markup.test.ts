import { describe, expect, it } from 'vitest';
import {
  createPenMarkup,
  createPolyCloud,
  ellipseEdgeDistance,
  calloutLeaderStart,
  createCallout,
  applyStylePatch,
  constrainMarkupEnd,
  dashPattern,
  DEFAULT_FILL_OPACITY,
  estimateTextWidth,
  markupFill,
  textBoxRect,
  withAlpha,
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

describe('markup styles', () => {
  it('fills a box, defaulting to see-through, and removes the fill again', () => {
    const filled = applyStylePatch(box, { fill: '#1971c2' });
    expect(markupFill(filled)).toEqual({ color: '#1971c2', opacity: DEFAULT_FILL_OPACITY });
    const solid = applyStylePatch(filled, { fillOpacity: 1 });
    expect(markupFill(solid)?.opacity).toBe(1);
    const none = applyStylePatch(solid, { fill: null });
    expect(markupFill(none)).toBeNull();
    expect('fillOpacity' in none.style).toBe(false);
  });

  it('ignores styles that do not apply to the kind', () => {
    expect(applyStylePatch(line, { fill: '#000', bold: true, heads: 'both' })).toBe(line);
    expect(applyStylePatch(note, { width: 3, dash: 'dashed' })).toBe(note);
    // Highlights keep their own color and opacity.
    const h = applyStylePatch(hl, { color: '#000', opacity: 0.2 });
    expect(h).toBe(hl);
    expect(applyStylePatch(hl, { highlightColor: '#0f0' }).style).toMatchObject({
      stroke: '#0f0',
      fill: '#0f0',
    });
  });

  it('returns the same markup when nothing changes (no empty undo steps)', () => {
    expect(applyStylePatch(line, { color: '#f00', width: 1, dash: 'solid' })).toBe(line);
  });

  it('keeps defaults out of the saved style', () => {
    const dashed = applyStylePatch(line, { dash: 'dashed' });
    expect(dashed.style.dash).toBe('dashed');
    expect('dash' in applyStylePatch(dashed, { dash: 'solid' }).style).toBe(false);
  });

  it('sets text bold, boxed and size', () => {
    const t = applyStylePatch(note, { bold: true, boxed: true, fontSize: 18 });
    expect(t.style).toMatchObject({ bold: true, boxed: true });
    expect(t.kind === 'text' && t.fontSize).toBe(18);
  });

  it('scales dashes with the line weight; dots are zero-length dashes', () => {
    expect(dashPattern(line.style)).toBeUndefined();
    const thin = dashPattern({ ...line.style, dash: 'dashed', strokeWidth: 1 })!;
    const thick = dashPattern({ ...line.style, dash: 'dashed', strokeWidth: 3 })!;
    expect(thick[0]).toBeGreaterThan(thin[0]);
    expect(dashPattern({ ...line.style, dash: 'dotted' })![0]).toBe(0);
  });

  it('picks a filled box anywhere inside, an empty one only by its edge', () => {
    const inside = { x: 50, y: 50 };
    expect(hitMarkup(box, inside, 2)).toBe(false);
    expect(hitMarkup(applyStylePatch(box, { fill: '#fff' }), inside, 2)).toBe(true);
  });

  it('sizes a text box around the words', () => {
    const t = applyStylePatch(note, { boxed: true });
    if (t.kind !== 'text') throw new Error('expected text');
    const r = textBoxRect(t);
    expect(r.x).toBeLessThan(10);
    expect(r.w).toBeGreaterThan(estimateTextWidth('Relocate rack', 12));
    expect(estimateTextWidth('WWW', 10)).toBeGreaterThan(estimateTextWidth('iii', 10));
    expect(estimateTextWidth('AB', 10, true)).toBeGreaterThan(estimateTextWidth('AB', 10));
  });

  it('turns hex into rgba for screen fills', () => {
    expect(withAlpha('#ff8000', 0.5)).toBe('rgba(255, 128, 0, 0.5)');
  });
});

describe('callouts', () => {
  const callout = createCallout(
    's1',
    { x: 0, y: 0 },
    { x: 100, y: 100 },
    'Verify rack',
    12,
    markupStyle('callout', '#e03131', 1),
  );
  if (callout.kind !== 'callout') throw new Error('expected a callout');

  it('leaves the box from the side facing the tip', () => {
    const box = { x: 100, y: 100, w: 80, h: 20 };
    expect(calloutLeaderStart(box, { x: 0, y: 110 })).toEqual({ x: 100, y: 110 }); // left
    expect(calloutLeaderStart(box, { x: 300, y: 105 })).toEqual({ x: 180, y: 110 }); // right
    expect(calloutLeaderStart(box, { x: 140, y: 0 })).toEqual({ x: 140, y: 100 }); // above
    expect(calloutLeaderStart(box, { x: 150, y: 400 })).toEqual({ x: 140, y: 120 }); // below
    expect(calloutLeaderStart(box, { x: 120, y: 110 })).toBeNull(); // inside: no leader
  });

  it('is picked by its box or its leader, not by empty space', () => {
    expect(hitMarkup(callout, { x: 110, y: 105 }, 1)).toBe(true); // in the box
    expect(hitMarkup(callout, { x: 2, y: 2 }, 2)).toBe(true); // near the tip
    expect(hitMarkup(callout, { x: 0, y: 90 }, 2)).toBe(false);
  });

  it('moves as a whole, or by its tip or box handle alone', () => {
    const moved = translateMarkup(callout, 10, 5);
    expect(moved.kind === 'callout' && [moved.tip, moved.position]).toEqual([
      { x: 10, y: 5 },
      { x: 110, y: 105 },
    ]);
    const [tipHandle, boxHandle] = markupHandles(callout);
    expect(tipHandle).toEqual({ x: 0, y: 0 });
    const aimed = reshapeMarkup(callout, 0, { x: 50, y: 0 }, boxHandle);
    expect(aimed.kind === 'callout' && aimed.tip).toEqual({ x: 50, y: 0 });
    expect(aimed.kind === 'callout' && aimed.position).toEqual(callout.position);
    // Dragging the box corner puts the corner there; the text keeps its margin inside.
    const shifted = reshapeMarkup(callout, 1, { x: 200, y: 200 }, tipHandle);
    expect(markupHandles(shifted)[1].x).toBeCloseTo(200);
    expect(shifted.kind === 'callout' && shifted.tip).toEqual(callout.tip);
  });

  it('takes size, bold, weight and dashes but not a fill or a box toggle', () => {
    const c = applyStylePatch(callout, {
      fontSize: 18,
      bold: true,
      width: 2,
      dash: 'dashed',
      fill: '#000',
      boxed: true,
    });
    expect(c.kind === 'callout' && c.fontSize).toBe(18);
    expect(c.style).toMatchObject({ bold: true, strokeWidth: 2, dash: 'dashed' });
    expect(c.style.fill).toBeUndefined();
    expect(c.style.boxed).toBeUndefined();
  });
});

describe('ellipses', () => {
  const oval = createTwoPointMarkup('ellipse', 's1', { x: 0, y: 0 }, { x: 200, y: 100 }, red);
  const r = { x: 0, y: 0, w: 200, h: 100 };

  it('measures distance to the curved edge', () => {
    expect(ellipseEdgeDistance(r, { x: 200, y: 50 }).distance).toBeCloseTo(0); // right end
    expect(ellipseEdgeDistance(r, { x: 100, y: 0 }).distance).toBeCloseTo(0); // top
    expect(ellipseEdgeDistance(r, { x: 100, y: 50 }).inside).toBe(true);
    // The box corner is well outside the curve.
    expect(ellipseEdgeDistance(r, { x: 0, y: 0 }).distance).toBeGreaterThan(20);
  });

  it('is picked on its outline, or anywhere inside when filled', () => {
    expect(hitMarkup(oval, { x: 199, y: 50 }, 2)).toBe(true);
    expect(hitMarkup(oval, { x: 100, y: 50 }, 2)).toBe(false);
    expect(hitMarkup(oval, { x: 2, y: 2 }, 2)).toBe(false); // box corner, not the curve
    expect(hitMarkup(applyStylePatch(oval, { fill: '#fff' }), { x: 100, y: 50 }, 2)).toBe(true);
  });

  it('becomes a circle with Shift', () => {
    const end = constrainMarkupEnd('ellipse', { x: 0, y: 0 }, { x: 100, y: 40 }, true);
    expect(Math.abs(end.x)).toBeCloseTo(Math.abs(end.y));
  });
});

describe('pen strokes', () => {
  const style = markupStyle('pen', '#e03131', 2);
  const raw = Array.from({ length: 40 }, (_, i) => ({ x: i * 5, y: i % 2 ? 0.01 : 0 }));

  it('keeps a stroke, thinned, and drops a slip', () => {
    const m = createPenMarkup('s1', raw, 0.25, 3, style);
    expect(m?.kind === 'pen' && m.points.length).toBe(2); // a straight stroke needs two points
    expect(
      createPenMarkup(
        's1',
        [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
        0.25,
        3,
        style,
      ),
    ).toBeNull();
    expect(createPenMarkup('s1', [{ x: 0, y: 0 }], 0.25, 0, style)).toBeNull();
  });

  it('is picked near the stroke, moved whole, and has no dots', () => {
    const m = createPenMarkup('s1', raw, 0.25, 3, style)!;
    expect(hitMarkup(m, { x: 100, y: 2 }, 1.5)).toBe(true); // within tolerance + half the width
    expect(hitMarkup(m, { x: 100, y: 10 }, 1.5)).toBe(false);
    expect(markupHandles(m)).toEqual([]);
    const moved = translateMarkup(m, 10, 20);
    expect(moved.kind === 'pen' && moved.points[0]).toEqual({ x: 10, y: 20 });
  });

  it('takes weight and dashes but no fill', () => {
    const m = createPenMarkup('s1', raw, 0.25, 3, style)!;
    const s = applyStylePatch(m, { width: 4, dash: 'dotted', fill: '#000' }).style;
    expect(s).toMatchObject({ strokeWidth: 4, dash: 'dotted' });
    expect(s.fill).toBeUndefined();
  });
});

describe('polygon clouds', () => {
  const corners = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 50 },
    { x: 50, y: 50 },
    { x: 50, y: 100 },
    { x: 0, y: 100 },
  ];
  const cloud = createPolyCloud('s1', corners, markupStyle('polycloud', '#e03131', 1));

  it('is picked on its outline, not in the empty middle unless filled', () => {
    expect(hitMarkup(cloud, { x: 75, y: 1 }, 1)).toBe(true);
    expect(hitMarkup(cloud, { x: 25, y: 25 }, 1)).toBe(false);
    expect(hitMarkup(cloud, { x: 80, y: 80 }, 1)).toBe(false); // the notch of the L
    const filled = applyStylePatch(cloud, { fill: '#1971c2' });
    expect(hitMarkup(filled, { x: 25, y: 25 }, 1)).toBe(true);
    expect(hitMarkup(filled, { x: 80, y: 80 }, 1)).toBe(false);
  });

  it('has a dot per corner; dragging one moves only that corner', () => {
    expect(markupHandles(cloud)).toEqual(corners);
    expect(fixedPointForHandle(cloud, 0)).toEqual(corners[5]); // Shift snaps against the one before
    const moved = reshapeMarkup(cloud, 3, { x: 60, y: 60 }, corners[2]);
    expect(moved.kind === 'polycloud' && moved.points[3]).toEqual({ x: 60, y: 60 });
    expect(moved.kind === 'polycloud' && moved.points[2]).toEqual(corners[2]);
  });

  it('moves whole and takes a fill', () => {
    const moved = translateMarkup(cloud, 5, 5);
    expect(moved.kind === 'polycloud' && moved.points[0]).toEqual({ x: 5, y: 5 });
    expect(applyStylePatch(cloud, { fill: '#fff' }).style.fill).toBe('#fff');
  });

  it('snaps a corner to 0/45/90° from the previous one with Shift', () => {
    expect(constrainMarkupEnd('polycloud', { x: 0, y: 0 }, { x: 100, y: 3 }, true).y).toBeCloseTo(
      0,
    );
  });
});
