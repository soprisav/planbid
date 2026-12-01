/**
 * Markup helpers: building markups from clicks, their edit handles, hit
 * testing, moving and reshaping. Pure functions on the data model.
 */

import { distanceToSegment, snapAngle, type Point } from '../core/geometry';
import {
  cloudArcSize,
  distanceToRectEdge,
  pointInRect,
  rectCorners,
  rectFromCorners,
  squareCorner,
  textBounds,
  type Rect,
} from '../core/shapes';
import { newId } from './factories';
import type { Id, Markup, MarkupKind, MarkupStyle } from './types';

export const MARKUP_LABEL: Record<MarkupKind, string> = {
  cloud: 'Cloud',
  arrow: 'Arrow',
  line: 'Line',
  rect: 'Box',
  text: 'Text',
  highlight: 'Highlight',
};

/** Kinds drawn with two clicks (start → end, or corner → corner). */
export function isTwoPointKind(kind: MarkupKind): boolean {
  return kind !== 'text';
}

/** Kinds stored as a rectangle. */
export function isRectKind(kind: MarkupKind): kind is 'rect' | 'cloud' | 'highlight' {
  return kind === 'rect' || kind === 'cloud' || kind === 'highlight';
}

/** Highlights are see-through so the drawing shows through. */
export const HIGHLIGHT_OPACITY = 0.35;

export function markupStyle(kind: MarkupKind, color: string, strokeWidth: number): MarkupStyle {
  return kind === 'highlight'
    ? { stroke: color, strokeWidth: 0, fill: color, opacity: HIGHLIGHT_OPACITY }
    : { stroke: color, strokeWidth, opacity: 1 };
}

/**
 * Where the second click lands with Shift held: lines and arrows snap to
 * 0/45/90°, boxes become squares.
 */
export function constrainMarkupEnd(kind: MarkupKind, a: Point, b: Point, shift: boolean): Point {
  if (!shift) return b;
  if (kind === 'line' || kind === 'arrow') return snapAngle(a, b);
  if (isRectKind(kind)) return squareCorner(a, b);
  return b;
}

/** A two-click markup from its two points. */
export function createTwoPointMarkup(
  kind: Exclude<MarkupKind, 'text'>,
  sheetId: Id,
  a: Point,
  b: Point,
  style: MarkupStyle,
): Markup {
  const base = { id: newId(), sheetId, style: { ...style } };
  if (kind === 'line' || kind === 'arrow') {
    return { ...base, kind, points: [{ ...a }, { ...b }] };
  }
  return { ...base, kind, rect: rectFromCorners(a, b) };
}

export function createTextMarkup(
  sheetId: Id,
  position: Point,
  text: string,
  fontSize: number,
  color: string,
): Markup {
  return {
    id: newId(),
    sheetId,
    kind: 'text',
    position: { ...position },
    text,
    fontSize,
    style: { stroke: color, strokeWidth: 0, opacity: 1 },
  };
}

/** Whether a two-click shape is big enough to keep (guards against accidental double-clicks). */
export function isMeaningful(kind: MarkupKind, a: Point, b: Point, minSize: number): boolean {
  if (kind === 'line' || kind === 'arrow') return Math.hypot(b.x - a.x, b.y - a.y) >= minSize;
  const r = rectFromCorners(a, b);
  return r.w >= minSize && r.h >= minSize;
}

/** The dots you can drag to reshape a markup. Text has none (drag it to move). */
export function markupHandles(m: Markup): Point[] {
  switch (m.kind) {
    case 'line':
    case 'arrow':
      return m.points;
    case 'rect':
    case 'cloud':
    case 'highlight':
      return rectCorners(m.rect);
    case 'text':
      return [];
  }
}

/** The box a text markup covers (approximate). */
export function textMarkupBounds(m: Extract<Markup, { kind: 'text' }>): Rect {
  return textBounds(m.position, m.text, m.fontSize);
}

/**
 * Whether `p` touches the markup. Lines, boxes and clouds are picked by their
 * outline (so a cloud around a room doesn't swallow clicks inside it);
 * highlights and text by their whole area.
 */
export function hitMarkup(m: Markup, p: Point, tolerance: number): boolean {
  switch (m.kind) {
    case 'line':
    case 'arrow':
      return distanceToSegment(p, m.points[0], m.points[1]) <= tolerance + m.style.strokeWidth / 2;
    case 'rect':
      return distanceToRectEdge(p, m.rect) <= tolerance + m.style.strokeWidth / 2;
    case 'cloud':
      // Bumps reach out about half an arc beyond the rectangle.
      return (
        distanceToRectEdge(p, m.rect) <= tolerance + cloudArcSize(m.style.strokeWidth) / 2 &&
        !pointInRect(p, insetRect(m.rect, tolerance))
      );
    case 'highlight':
      return pointInRect(p, m.rect, tolerance);
    case 'text':
      return pointInRect(p, textMarkupBounds(m), tolerance);
  }
}

function insetRect(r: Rect, d: number): Rect {
  return { x: r.x + d, y: r.y + d, w: Math.max(0, r.w - 2 * d), h: Math.max(0, r.h - 2 * d) };
}

/** Top-most markup under `p` (later markups are drawn on top), or null. */
export function pickMarkup(markups: readonly Markup[], p: Point, tolerance: number): Markup | null {
  for (let i = markups.length - 1; i >= 0; i--) {
    if (hitMarkup(markups[i], p, tolerance)) return markups[i];
  }
  return null;
}

/** The markup shifted by (dx, dy) sheet points. */
export function translateMarkup(m: Markup, dx: number, dy: number): Markup {
  const mv = (q: Point): Point => ({ x: q.x + dx, y: q.y + dy });
  switch (m.kind) {
    case 'line':
    case 'arrow':
      return { ...m, points: [mv(m.points[0]), mv(m.points[1])] };
    case 'rect':
    case 'cloud':
    case 'highlight':
      return { ...m, rect: { ...m.rect, x: m.rect.x + dx, y: m.rect.y + dy } };
    case 'text':
      return { ...m, position: mv(m.position) };
  }
}

/**
 * For a handle drag: the point that stays put while handle `index` moves.
 * For a line it's the other end; for a box, the opposite corner.
 */
export function fixedPointForHandle(m: Markup, index: number): Point | null {
  const handles = markupHandles(m);
  if (index < 0 || index >= handles.length) return null;
  if (m.kind === 'line' || m.kind === 'arrow') return handles[1 - index];
  return handles[(index + 2) % 4];
}

/** The markup with handle `index` moved to `p`, given the point held fixed. */
export function reshapeMarkup(m: Markup, index: number, p: Point, fixed: Point): Markup {
  switch (m.kind) {
    case 'line':
    case 'arrow':
      return {
        ...m,
        points: index === 0 ? [{ ...p }, { ...fixed }] : [{ ...fixed }, { ...p }],
      };
    case 'rect':
    case 'cloud':
    case 'highlight':
      return { ...m, rect: rectFromCorners(fixed, p) };
    case 'text':
      return m;
  }
}

/** Outline points for the magnifier while reshaping. */
export function markupOutline(m: Markup): { points: Point[]; closed: boolean } {
  switch (m.kind) {
    case 'line':
    case 'arrow':
      return { points: m.points, closed: false };
    case 'text':
      return { points: rectCorners(textMarkupBounds(m)), closed: true };
    default:
      return { points: rectCorners(m.rect), closed: true };
  }
}
