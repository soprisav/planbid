/**
 * Markup helpers: building markups from clicks, their edit handles, hit
 * testing, moving and reshaping. Pure functions on the data model.
 */

import {
  distanceToPolyline,
  distanceToSegment,
  pointInPolygon,
  simplifyPath,
  snapAngle,
  type Point,
} from '../core/geometry';
import {
  cloudArcSize,
  distanceToRectEdge,
  pointInRect,
  rectCorners,
  rectFromCorners,
  squareCorner,
  TEXT_LINE_HEIGHT,
  textBounds,
  type Rect,
} from '../core/shapes';
import { newId } from './factories';
import type { ArrowHeads, Id, LineDash, Markup, MarkupKind, MarkupStyle } from './types';

export const MARKUP_LABEL: Record<MarkupKind, string> = {
  cloud: 'Cloud',
  arrow: 'Arrow',
  line: 'Line',
  rect: 'Box',
  ellipse: 'Ellipse',
  text: 'Text',
  highlight: 'Highlight',
  callout: 'Callout',
  pen: 'Pen',
  polycloud: 'Polygon cloud',
};

/** Kinds drawn with two clicks (start → end, or corner → corner). */
export function isTwoPointKind(kind: MarkupKind): boolean {
  return kind !== 'text' && kind !== 'callout' && kind !== 'pen' && kind !== 'polycloud';
}

/** Kinds that carry typed text (size, bold, double-click to edit). */
export function hasText(kind: MarkupKind): kind is 'text' | 'callout' {
  return kind === 'text' || kind === 'callout';
}

type TextMarkup = Extract<Markup, { kind: 'text' | 'callout' }>;
type Callout = Extract<Markup, { kind: 'callout' }>;

/** Kinds stored as a rectangle. */
export function isRectKind(kind: MarkupKind): kind is 'rect' | 'ellipse' | 'cloud' | 'highlight' {
  return kind === 'rect' || kind === 'ellipse' || kind === 'cloud' || kind === 'highlight';
}

/** Highlights are see-through so the drawing shows through. */
export const HIGHLIGHT_OPACITY = 0.35;

/** A new box or cloud fill starts this see-through, so the plan still reads under it. */
export const DEFAULT_FILL_OPACITY = 0.2;

export function markupStyle(
  kind: MarkupKind,
  color: string,
  strokeWidth: number,
  extra: Partial<MarkupStyle> = {},
): MarkupStyle {
  return kind === 'highlight'
    ? { stroke: color, strokeWidth: 0, fill: color, opacity: HIGHLIGHT_OPACITY, ...extra }
    : { stroke: color, strokeWidth, opacity: 1, ...extra };
}

/** Kinds drawn with a line that can be thick, thin, dashed or dotted. */
export function isLinedKind(
  kind: MarkupKind,
): kind is 'line' | 'arrow' | 'rect' | 'ellipse' | 'cloud' | 'callout' | 'pen' | 'polycloud' {
  return (
    kind === 'line' ||
    kind === 'arrow' ||
    kind === 'rect' ||
    kind === 'ellipse' ||
    kind === 'cloud' ||
    kind === 'callout' ||
    kind === 'pen' ||
    kind === 'polycloud'
  );
}

/** Kinds that can be filled. */
export function isFillableKind(
  kind: MarkupKind,
): kind is 'rect' | 'ellipse' | 'cloud' | 'polycloud' {
  return kind === 'rect' || kind === 'ellipse' || kind === 'cloud' || kind === 'polycloud';
}

/**
 * About how far `p` is from the edge of the ellipse inscribed in `r` (measured along the line
 * from the center, which is close enough for picking), and whether it's inside.
 */
export function ellipseEdgeDistance(r: Rect, p: Point): { distance: number; inside: boolean } {
  const rx = r.w / 2;
  const ry = r.h / 2;
  const dx = p.x - (r.x + rx);
  const dy = p.y - (r.y + ry);
  const fromCenter = Math.hypot(dx, dy);
  if (rx <= 0 || ry <= 0) return { distance: fromCenter, inside: false };
  const d = Math.hypot(dx / rx, dy / ry); // 1 on the edge
  if (d === 0) return { distance: Math.min(rx, ry), inside: true };
  return { distance: fromCenter * Math.abs(1 - 1 / d), inside: d <= 1 };
}

/**
 * The dash pattern in sheet points (shared by screen and PDF so they match), or undefined for a
 * solid line. Lengths scale with the line weight. Dotted needs round caps: each dot is a
 * zero-length dash.
 */
export function dashPattern(style: MarkupStyle): number[] | undefined {
  const w = Math.max(style.strokeWidth, 0.5);
  if (style.dash === 'dashed') return [Math.max(3, w * 4), Math.max(2, w * 3)];
  if (style.dash === 'dotted') return [0, Math.max(1.5, w * 2.5)];
  return undefined;
}

/** A box or cloud's fill and how solid it is, or null when it has none. */
export function markupFill(m: Markup): { color: string; opacity: number } | null {
  if (!isFillableKind(m.kind) || !m.style.fill) return null;
  return { color: m.style.fill, opacity: m.style.fillOpacity ?? DEFAULT_FILL_OPACITY };
}

/** Arrowhead length in sheet points for a line weight (screen and PDF). */
export function arrowHeadLength(strokeWidth: number): number {
  return 4 + strokeWidth * 3;
}

/** Border weight of boxed text, in points. */
export const TEXT_BOX_BORDER = 0.75;

/** '#rrggbb' at an alpha, as an rgba() color for the screen. */
export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  if (!/^#[0-9a-f]{6}/i.test(hex) || Number.isNaN(n)) return hex;
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

export function arrowHeads(style: MarkupStyle): ArrowHeads {
  return style.heads ?? 'end';
}

/**
 * Width of a line of text in Helvetica, close enough to size a box around it (within a few
 * percent; capitals are wide, lowercase narrow, digits fixed).
 */
export function estimateTextWidth(text: string, fontSize: number, bold = false): number {
  let em = 0;
  for (const ch of text) {
    if (ch === ' ') em += 0.278;
    else if (/[0-9]/.test(ch)) em += 0.556;
    else if (/[MW]/.test(ch)) em += 0.86;
    else if (/[A-Z]/.test(ch)) em += 0.68;
    else if (/[fijlrt]/.test(ch)) em += 0.3;
    else if (/[mw]/.test(ch)) em += 0.8;
    else if (/[a-z]/.test(ch)) em += 0.54;
    else if (/[.,:;'!|]/.test(ch)) em += 0.28;
    else em += 0.5;
  }
  return em * fontSize * (bold ? 1.06 : 1);
}

/** The margin between text and the box around it (boxed text, callouts). */
export function textBoxPad(fontSize: number): Point {
  return { x: fontSize * 0.35, y: fontSize * 0.2 };
}

/** The box drawn behind boxed text or a callout: the lines' extent plus a margin. */
export function textBoxRect(m: TextMarkup): Rect {
  const lines = m.text.split('\n');
  const w = Math.max(...lines.map((l) => estimateTextWidth(l, m.fontSize, m.style.bold)));
  const pad = textBoxPad(m.fontSize);
  return {
    x: m.position.x - pad.x,
    y: m.position.y - pad.y,
    w: w + 2 * pad.x,
    h: lines.length * m.fontSize * TEXT_LINE_HEIGHT + 2 * pad.y,
  };
}

/**
 * Where a callout's leader leaves its box: the middle of the side facing the tip (left or
 * right when the tip is more beside the box than above or below it). Null when the tip is
 * inside the box, which draws no leader.
 */
export function calloutLeaderStart(box: Rect, tip: Point): Point | null {
  if (pointInRect(tip, box)) return null;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  // How far outside the box the tip is, sideways and up/down.
  const dx = Math.max(box.x - tip.x, tip.x - (box.x + box.w), 0);
  const dy = Math.max(box.y - tip.y, tip.y - (box.y + box.h), 0);
  if (dx >= dy) return { x: tip.x < cx ? box.x : box.x + box.w, y: cy };
  return { x: cx, y: tip.y < cy ? box.y : box.y + box.h };
}

export function createCallout(
  sheetId: Id,
  tip: Point,
  position: Point,
  text: string,
  fontSize: number,
  style: MarkupStyle,
): Callout {
  return {
    id: newId(),
    sheetId,
    kind: 'callout',
    tip: { ...tip },
    position: { ...position },
    text,
    fontSize,
    style: { ...style },
  };
}

/** A style change from the panel. Fields that don't apply to a markup's kind are ignored. */
export interface MarkupStylePatch {
  /** Line or text color (not highlights). */
  color?: string;
  highlightColor?: string;
  width?: number;
  fontSize?: number;
  /** Box/cloud fill; null removes it. */
  fill?: string | null;
  fillOpacity?: number;
  /** Opacity of everything but highlights. */
  opacity?: number;
  highlightOpacity?: number;
  dash?: LineDash;
  heads?: ArrowHeads;
  bold?: boolean;
  boxed?: boolean;
}

/** The markup with a style change applied, or the same object when nothing changes. */
export function applyStylePatch(m: Markup, p: MarkupStylePatch): Markup {
  const s: MarkupStyle = { ...m.style };
  if (m.kind === 'highlight') {
    if (p.highlightColor) s.stroke = s.fill = p.highlightColor;
    if (p.highlightOpacity !== undefined) s.opacity = p.highlightOpacity;
  } else {
    if (p.color) s.stroke = p.color;
    if (p.opacity !== undefined) s.opacity = p.opacity;
  }
  if (isLinedKind(m.kind)) {
    if (p.width !== undefined && p.width > 0) s.strokeWidth = p.width;
    if (p.dash) setOrDrop(s, 'dash', p.dash, 'solid');
  }
  if (m.kind === 'arrow' && p.heads) setOrDrop(s, 'heads', p.heads, 'end');
  if (isFillableKind(m.kind)) {
    if (p.fill === null) {
      delete s.fill;
      delete s.fillOpacity;
    } else if (p.fill) {
      s.fill = p.fill;
      s.fillOpacity ??= DEFAULT_FILL_OPACITY;
    }
    if (p.fillOpacity !== undefined && s.fill) s.fillOpacity = p.fillOpacity;
  }
  let fontSize = hasText(m.kind) ? (m as TextMarkup).fontSize : 0;
  if (hasText(m.kind)) {
    if (p.bold !== undefined) setOrDrop(s, 'bold', p.bold, false);
    if (p.fontSize !== undefined && p.fontSize > 0) fontSize = p.fontSize;
  }
  if (m.kind === 'text' && p.boxed !== undefined) setOrDrop(s, 'boxed', p.boxed, false);
  const sameStyle = Object.keys({ ...s, ...m.style }).every(
    (k) => s[k as keyof MarkupStyle] === m.style[k as keyof MarkupStyle],
  );
  if (m.kind === 'text' || m.kind === 'callout') {
    if (sameStyle && fontSize === m.fontSize) return m;
    return { ...m, style: s, fontSize };
  }
  return sameStyle ? m : { ...m, style: s };
}

/** Store a value, or leave the field out when it's the default (keeps saved files lean). */
function setOrDrop<K extends 'dash' | 'heads' | 'bold' | 'boxed'>(
  s: MarkupStyle,
  key: K,
  value: NonNullable<MarkupStyle[K]>,
  fallback: NonNullable<MarkupStyle[K]>,
): void {
  if (value === fallback) delete s[key];
  else s[key] = value;
}

/**
 * Where the second click lands with Shift held: lines and arrows snap to
 * 0/45/90°, boxes become squares.
 */
export function constrainMarkupEnd(kind: MarkupKind, a: Point, b: Point, shift: boolean): Point {
  if (!shift) return b;
  if (kind === 'line' || kind === 'arrow' || kind === 'polycloud') return snapAngle(a, b);
  if (isRectKind(kind)) return squareCorner(a, b);
  return b;
}

/** A two-click markup from its two points. */
export function createTwoPointMarkup(
  kind: Exclude<MarkupKind, 'text' | 'callout' | 'pen' | 'polycloud'>,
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

/** The box around a pen stroke (for the selection outline). */
export function penBounds(m: Extract<Markup, { kind: 'pen' }>): Rect {
  const xs = m.points.map((q) => q.x);
  const ys = m.points.map((q) => q.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/**
 * A pen markup from the raw points of a stroke, thinned to within `tolerance` (sheet points),
 * or null when the stroke is too short to be anything but a slip.
 */
export function createPenMarkup(
  sheetId: Id,
  raw: readonly Point[],
  tolerance: number,
  minLength: number,
  style: MarkupStyle,
): Markup | null {
  let length = 0;
  for (let i = 1; i < raw.length; i++) {
    length += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y);
  }
  if (raw.length < 2 || length < minLength) return null;
  return { id: newId(), sheetId, kind: 'pen', style, points: simplifyPath(raw, tolerance) };
}

/** A polygon cloud through `points` (at least three), in click order. */
export function createPolyCloud(sheetId: Id, points: readonly Point[], style: MarkupStyle): Markup {
  return { id: newId(), sheetId, kind: 'polycloud', style, points: points.map((q) => ({ ...q })) };
}

/** Whether a two-click shape is big enough to keep (guards against accidental double-clicks). */
export function isMeaningful(kind: MarkupKind, a: Point, b: Point, minSize: number): boolean {
  if (kind === 'line' || kind === 'arrow') return Math.hypot(b.x - a.x, b.y - a.y) >= minSize;
  const r = rectFromCorners(a, b);
  return r.w >= minSize && r.h >= minSize;
}

/** The dots you can drag to reshape a markup. Text and pen strokes have none (drag to move). */
export function markupHandles(m: Markup): Point[] {
  switch (m.kind) {
    case 'line':
    case 'arrow':
    case 'polycloud':
      return m.points;
    case 'rect':
    case 'ellipse':
    case 'cloud':
    case 'highlight':
      return rectCorners(m.rect);
    case 'text':
    case 'pen':
      return [];
    case 'callout': {
      // The tip, and the box's top-left corner (drag it to move just the box).
      const box = textBoxRect(m);
      return [m.tip, { x: box.x, y: box.y }];
    }
  }
}

/** The box a text markup covers (approximate). */
export function textMarkupBounds(m: TextMarkup): Rect {
  return textBounds(m.position, m.text, m.fontSize);
}

/**
 * Whether `p` touches the markup. Lines, boxes, ellipses and clouds are picked by their
 * outline (so a cloud around a room doesn't swallow clicks inside it);
 * highlights and text by their whole area.
 */
export function hitMarkup(m: Markup, p: Point, tolerance: number): boolean {
  switch (m.kind) {
    case 'line':
    case 'arrow':
      return distanceToSegment(p, m.points[0], m.points[1]) <= tolerance + m.style.strokeWidth / 2;
    case 'rect':
      if (m.style.fill && pointInRect(p, m.rect, tolerance)) return true;
      return distanceToRectEdge(p, m.rect) <= tolerance + m.style.strokeWidth / 2;
    case 'ellipse': {
      const e = ellipseEdgeDistance(m.rect, p);
      if (m.style.fill && e.inside) return true;
      return e.distance <= tolerance + m.style.strokeWidth / 2;
    }
    case 'cloud':
      if (m.style.fill && pointInRect(p, m.rect, tolerance)) return true;
      // Bumps reach out about half an arc beyond the rectangle.
      return (
        distanceToRectEdge(p, m.rect) <= tolerance + cloudArcSize(m.style.strokeWidth) / 2 &&
        !pointInRect(p, insetRect(m.rect, tolerance))
      );
    case 'highlight':
      return pointInRect(p, m.rect, tolerance);
    case 'text':
      return pointInRect(p, m.style.boxed ? textBoxRect(m) : textMarkupBounds(m), tolerance);
    case 'pen':
      return distanceToPolyline(p, m.points) <= tolerance + m.style.strokeWidth / 2;
    case 'polycloud': {
      if (m.style.fill && pointInPolygon(p, m.points)) return true;
      // Like the box cloud: near the outline, give or take half a bump.
      const ring = [...m.points, m.points[0]];
      return distanceToPolyline(p, ring) <= tolerance + cloudArcSize(m.style.strokeWidth) / 2;
    }
    case 'callout': {
      const box = textBoxRect(m);
      if (pointInRect(p, box, tolerance)) return true;
      const start = calloutLeaderStart(box, m.tip);
      return !!start && distanceToSegment(p, start, m.tip) <= tolerance + m.style.strokeWidth / 2;
    }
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
    case 'ellipse':
    case 'cloud':
    case 'highlight':
      return { ...m, rect: { ...m.rect, x: m.rect.x + dx, y: m.rect.y + dy } };
    case 'text':
      return { ...m, position: mv(m.position) };
    case 'callout':
      return { ...m, tip: mv(m.tip), position: mv(m.position) };
    case 'pen':
    case 'polycloud':
      return { ...m, points: m.points.map(mv) };
  }
}

/**
 * For a handle drag: the point that stays put while handle `index` moves.
 * For a line it's the other end; for a box, the opposite corner.
 */
export function fixedPointForHandle(m: Markup, index: number): Point | null {
  const handles = markupHandles(m);
  if (index < 0 || index >= handles.length) return null;
  if (m.kind === 'line' || m.kind === 'arrow' || m.kind === 'callout') return handles[1 - index];
  // A polygon corner snaps (Shift) against the corner before it.
  if (m.kind === 'polycloud') return handles[(index + handles.length - 1) % handles.length];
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
    case 'ellipse':
    case 'cloud':
    case 'highlight':
      return { ...m, rect: rectFromCorners(fixed, p) };
    case 'text':
    case 'pen':
      return m;
    case 'polycloud':
      return { ...m, points: m.points.map((q, i) => (i === index ? { ...p } : q)) };
    case 'callout': {
      if (index === 0) return { ...m, tip: { ...p } };
      // The handle is the box's corner; the text sits a margin inside it.
      const pad = textBoxPad(m.fontSize);
      return { ...m, position: { x: p.x + pad.x, y: p.y + pad.y } };
    }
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
    case 'pen':
      return { points: m.points, closed: false };
    case 'polycloud':
      return { points: m.points, closed: true };
    case 'callout': {
      const box = textBoxRect(m);
      const start = calloutLeaderStart(box, m.tip);
      return start
        ? { points: [start, m.tip], closed: false }
        : { points: rectCorners(box), closed: true };
    }
    default:
      return { points: rectCorners(m.rect), closed: true };
  }
}
