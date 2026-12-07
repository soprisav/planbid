/**
 * What to draw on an exported sheet, as plain data: paths and text in sheet
 * space (PDF points, y down, as displayed). It mirrors the on-screen overlay
 * (viewer/*Shapes.tsx) without selection handles. Things that stay a fixed
 * size on screen (cable lines, measurement labels) get a fixed size on paper.
 *
 * Pure: no PDF library, no DOM. Text width comes in through `measure`, so the
 * same layout code runs in tests and in the real export.
 */

import { deviceTagText } from '../model/deviceLabel';
import { polygonCentroid, polylineMidpoint, type Point } from '../core/geometry';
import {
  cloudArcSize,
  cloudPath,
  cloudPolygonPath,
  TEXT_LINE_HEIGHT,
  type Rect,
} from '../core/shapes';
import { parseSvgPath, transformPath, type Matrix, type PathSeg } from '../core/svgPath';
import { runLabel } from '../model/cable';
import {
  arrowHeadLength,
  arrowHeads,
  calloutLeaderStart,
  dashPattern,
  markupFill,
  TEXT_BOX_BORDER,
  textBoxRect,
} from '../model/markup';
import { measurementValue } from '../model/measure';
import {
  alsoOnText,
  BLOCK,
  blockLines,
  blockRect,
  fitText,
  isSchematic,
  schematicScale,
} from '../model/schematic';
import {
  connectionLabelPoint,
  connectionsOnPage,
  endDirection,
  pageConnections,
  type OffPageFlag,
} from '../model/connection';
import type {
  CableType,
  Connection,
  Device,
  Markup,
  Measurement,
  Project,
  SchematicBlock,
  SchematicFrame,
  Sheet,
} from '../model/types';
import { framesOnPage } from '../model/frames';
import type { LoadedSymbol } from '../symbols/library';
import type { LabelBox, SymbolBody } from '../core/clearSpace';
import {
  ATTR_SIZE,
  LABEL_BACKING,
  LABEL_BACKING_PAD,
  TAG_SIZE,
  TILE,
  TILE_INK,
} from '../symbols/tile';

export interface StrokeStyle {
  color: string;
  width: number;
  dash?: number[];
  round?: boolean; // round caps and joins
}

export type DrawOp =
  | {
      kind: 'path';
      segs: PathSeg[];
      stroke?: StrokeStyle;
      fill?: string;
      opacity?: number;
      /** Multiply like a highlighter, so linework underneath stays black. */
      multiply?: boolean;
    }
  | {
      kind: 'text';
      text: string;
      /** Anchor on the baseline: left end, middle or right end per `align`. */
      at: Point;
      size: number;
      bold: boolean;
      color: string;
      align: TextAlign;
      /** Degrees clockwise (as on screen). */
      rotation?: number;
      opacity?: number;
      /** Fill a tight box behind the text (e.g. white), so it reads over busy linework. */
      backing?: string;
      /**
       * Draw only the backing box, not the text. Devices draw their label boxes this way first,
       * under the symbol, so a box can never cover the tile; the text follows on top.
       */
      backingOnly?: boolean;
    };

export type TextAlign = 'left' | 'center' | 'right';

/** Width of a single line of text on paper, in points. */
export type MeasureText = (text: string, size: number, bold: boolean) => number;

/** The symbol fields drawing needs. */
export type DrawableSymbol = Pick<LoadedSymbol, 'viewBox' | 'shapes' | 'look' | 'paperSize'>;
export type SymbolSource = (id: string) => DrawableSymbol | undefined;

/** Paper sizes for things drawn a constant size on screen. */
export const PAPER = {
  measureLine: 1,
  measureText: 7,
  cableLine: 1.5,
  cableText: 6,
};

const MEASURE_COLOR = '#bf5700'; // COLORS.measure
const LABEL_INK = '#1d232b';
const MISSING = '#868e96';

/**
 * Where the alphabetic baseline sits below the top of a line box, as a
 * multiple of the font size. Konva centers text in its line box; Helvetica's
 * baseline is about 0.27 em below the middle of the em box.
 */
export function baselineOffset(lineHeight: number): number {
  return lineHeight / 2 + 0.27;
}

/**
 * The white box behind a backed label, relative to the text's anchor point on
 * its baseline (sheet space, y down): from the cap height (0.72 em up) to just
 * below the baseline (0.2 em down), padded by LABEL_BACKING_PAD. The PDF
 * export, the screen overlay and the clear-space check all use this box.
 */
export function backingRect(width: number, size: number, align: TextAlign): Rect {
  const pad = size * LABEL_BACKING_PAD;
  const dx = align === 'center' ? -width / 2 : align === 'right' ? -width : 0;
  return { x: dx - pad, y: -size * 0.72 - pad, w: width + pad * 2, h: size * 0.92 + pad * 2 };
}

/** The boxes a device's backed labels (letters, tag) cover on the sheet. */
export function deviceLabelBoxes(
  d: Device,
  sym: DrawableSymbol | undefined,
  measure: MeasureText,
): LabelBox[] {
  if (!sym) return [];
  return deviceOps(d, sym).flatMap((o) => {
    if (o.kind !== 'text' || !o.backing) return [];
    const r = backingRect(measure(o.text, o.size, o.bold), o.size, o.align);
    // The tag is the only bold label; the letters are regular.
    const kind = o.bold ? 'tag' : 'letter';
    return [
      { deviceId: d.id, kind, text: o.text, box: { ...r, x: r.x + o.at.x, y: r.y + o.at.y } },
    ];
  });
}

/**
 * The area a device's symbol covers: its tile, or for line symbols the round
 * white backing behind them. Tiles stay upright when the icon turns.
 */
export function deviceBody(d: Device, sym: DrawableSymbol | undefined): SymbolBody | null {
  if (!sym) return null;
  const size = sym.paperSize;
  const box = { x: d.position.x - size / 2, y: d.position.y - size / 2, w: size, h: size };
  return { deviceId: d.id, box, round: sym.look.style !== 'tile' };
}

// ---------- small path builders ----------

export function rectSegs(r: Rect, corner = 0): PathSeg[] {
  if (corner <= 0) return polySegs(rectPoints(r), true);
  const c = Math.min(corner, r.w / 2, r.h / 2);
  const { x, y, w, h } = r;
  return parseSvgPath(
    `M${x + c} ${y} H${x + w - c} A${c} ${c} 0 0 1 ${x + w} ${y + c} ` +
      `V${y + h - c} A${c} ${c} 0 0 1 ${x + w - c} ${y + h} ` +
      `H${x + c} A${c} ${c} 0 0 1 ${x} ${y + h - c} V${y + c} A${c} ${c} 0 0 1 ${x + c} ${y} Z`,
  );
}

function rectPoints(r: Rect): Point[] {
  return [
    { x: r.x, y: r.y },
    { x: r.x + r.w, y: r.y },
    { x: r.x + r.w, y: r.y + r.h },
    { x: r.x, y: r.y + r.h },
  ];
}

export function polySegs(points: readonly Point[], closed: boolean): PathSeg[] {
  const segs: PathSeg[] = points.map((p, i) => ({ op: i === 0 ? 'M' : 'L', to: { ...p } }));
  if (closed) segs.push({ op: 'Z' });
  return segs;
}

export function circleSegs(c: Point, r: number): PathSeg[] {
  return ellipseSegs({ x: c.x - r, y: c.y - r, w: 2 * r, h: 2 * r });
}

/** The ellipse inscribed in `r`, as two half arcs (turned into curves). */
export function ellipseSegs(r: Rect): PathSeg[] {
  const rx = r.w / 2;
  const ry = r.h / 2;
  const cy = r.y + ry;
  return parseSvgPath(
    `M${r.x} ${cy} A${rx} ${ry} 0 1 0 ${r.x + r.w} ${cy} A${rx} ${ry} 0 1 0 ${r.x} ${cy} Z`,
  );
}

/**
 * A text label in a white box with a colored border. With `pointer`, `at` is
 * the tip of a small pointer below the box (like a callout on a line);
 * otherwise the box is centered on `at`.
 */
export function labelOps(
  at: Point,
  text: string,
  o: { size: number; textColor: string; border: string; pointer: boolean },
  measure: MeasureText,
): DrawOp[] {
  const pad = o.size * 0.35;
  const w = measure(text, o.size, true) + pad * 2;
  const h = o.size * 1.05 + pad * 2;
  const ph = o.pointer ? o.size * 0.5 : 0;
  const top = o.pointer ? at.y - ph - h : at.y - h / 2;
  const left = at.x - w / 2;
  const box: Point[] = [
    { x: left, y: top },
    { x: left + w, y: top },
    { x: left + w, y: top + h },
  ];
  if (o.pointer) {
    box.push({ x: at.x + ph * 0.8, y: top + h }, at, { x: at.x - ph * 0.8, y: top + h });
  }
  box.push({ x: left, y: top + h });
  return [
    {
      kind: 'path',
      segs: polySegs(box, true),
      fill: '#ffffff',
      stroke: { color: o.border, width: o.size * 0.1, round: true },
    },
    {
      kind: 'text',
      text,
      at: { x: at.x, y: top + pad + o.size * 0.8 },
      size: o.size,
      bold: true,
      color: o.textColor,
      align: 'center',
    },
  ];
}

// ---------- markups ----------

export function markupOps(m: Markup): DrawOp[] {
  const { stroke, strokeWidth, opacity } = m.style;
  const dash = dashPattern(m.style);
  const dotted = m.style.dash === 'dotted';
  const line: StrokeStyle = { color: stroke, width: strokeWidth, dash, round: dotted };
  /** A fill (under) and an outline (over), as on screen. */
  const filledOutline = (segs: PathSeg[], round: boolean): DrawOp[] => {
    const fill = markupFill(m);
    const ops: DrawOp[] = [];
    if (fill) ops.push({ kind: 'path', segs, fill: fill.color, opacity: fill.opacity * opacity });
    ops.push({ kind: 'path', segs, stroke: { ...line, round: round || dotted }, opacity });
    return ops;
  };
  switch (m.kind) {
    case 'line':
      return [
        {
          kind: 'path',
          segs: polySegs(m.points, false),
          stroke: { ...line, round: true },
          opacity,
        },
      ];
    case 'pen':
      return [
        {
          kind: 'path',
          segs: polySegs(m.points, false),
          stroke: { ...line, round: true },
          opacity,
        },
      ];
    case 'arrow': {
      const [a, b] = m.points;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len === 0) return [];
      const heads = arrowHeads(m.style);
      const atEnd = heads !== 'none';
      const atStart = heads === 'both';
      const ux = (b.x - a.x) / len;
      const uy = (b.y - a.y) / len;
      const head = arrowHeadLength(strokeWidth);
      // Stop the shaft inside each head so a thick round cap can't poke past the tip.
      const shaftStart = atStart ? { x: a.x + ux * head * 0.5, y: a.y + uy * head * 0.5 } : a;
      const shaftEnd = atEnd ? { x: b.x - ux * head * 0.5, y: b.y - uy * head * 0.5 } : b;
      const ops: DrawOp[] = [
        {
          kind: 'path',
          segs: polySegs([shaftStart, shaftEnd], false),
          stroke: { ...line, round: true },
          opacity,
        },
      ];
      if (atEnd) ops.push(arrowHeadOp(b, ux, uy, strokeWidth, stroke, opacity));
      if (atStart) ops.push(arrowHeadOp(a, -ux, -uy, strokeWidth, stroke, opacity));
      return ops;
    }
    case 'rect':
      return filledOutline(rectSegs(m.rect), false);
    case 'ellipse':
      return filledOutline(ellipseSegs(m.rect), true);
    case 'cloud':
      return filledOutline(parseSvgPath(cloudPath(m.rect, cloudArcSize(strokeWidth))), true);
    case 'polycloud':
      return filledOutline(
        parseSvgPath(cloudPolygonPath(m.points, cloudArcSize(strokeWidth))),
        true,
      );
    case 'highlight':
      return [
        {
          kind: 'path',
          segs: rectSegs(m.rect),
          fill: m.style.fill ?? stroke,
          opacity,
          multiply: true,
        },
      ];
    case 'text': {
      const ops: DrawOp[] = [];
      if (m.style.boxed) {
        ops.push({
          kind: 'path',
          segs: rectSegs(textBoxRect(m)),
          fill: '#ffffff',
          stroke: { color: stroke, width: TEXT_BOX_BORDER },
          opacity,
        });
      }
      return [...ops, ...textLineOps(m)];
    }
    case 'callout': {
      const box = textBoxRect(m);
      const ops: DrawOp[] = [];
      const start = calloutLeaderStart(box, m.tip);
      if (start) {
        const len = Math.hypot(m.tip.x - start.x, m.tip.y - start.y);
        const ux = (m.tip.x - start.x) / len;
        const uy = (m.tip.y - start.y) / len;
        const head = arrowHeadLength(strokeWidth);
        const shaftEnd = { x: m.tip.x - ux * head * 0.5, y: m.tip.y - uy * head * 0.5 };
        ops.push(
          {
            kind: 'path',
            segs: polySegs([start, shaftEnd], false),
            stroke: { ...line, round: true },
            opacity,
          },
          arrowHeadOp(m.tip, ux, uy, strokeWidth, stroke, opacity),
        );
      }
      ops.push({ kind: 'path', segs: rectSegs(box), fill: '#ffffff', stroke: line, opacity });
      return [...ops, ...textLineOps(m)];
    }
  }
}

/** A filled arrowhead with its tip at `tip`, pointing along the unit vector (dx, dy). */
function arrowHeadOp(
  tip: Point,
  dx: number,
  dy: number,
  strokeWidth: number,
  color: string,
  opacity: number,
): DrawOp {
  const head = arrowHeadLength(strokeWidth); // as MarkupShapes
  const half = head * 0.4;
  const base = { x: tip.x - dx * head, y: tip.y - dy * head };
  return {
    kind: 'path',
    segs: polySegs(
      [
        tip,
        { x: base.x - dy * half, y: base.y + dx * half },
        { x: base.x + dy * half, y: base.y - dx * half },
      ],
      true,
    ),
    fill: color,
    stroke: { color, width: strokeWidth, round: true },
    opacity,
  };
}

/** The lines of a text markup or callout, going down the page from its top-left. */
function textLineOps(m: Extract<Markup, { kind: 'text' | 'callout' }>): DrawOp[] {
  const step = m.fontSize * TEXT_LINE_HEIGHT;
  const first = m.fontSize * baselineOffset(TEXT_LINE_HEIGHT);
  return m.text.split('\n').flatMap((t, i): DrawOp[] =>
    t
      ? [
          {
            kind: 'text',
            text: t,
            at: { x: m.position.x, y: m.position.y + first + i * step },
            size: m.fontSize,
            bold: !!m.style.bold,
            color: m.style.stroke,
            align: 'left',
            opacity: m.style.opacity,
          },
        ]
      : [],
  );
}

// ---------- measurements ----------

export function measurementOps(
  m: Measurement,
  sheet: Sheet,
  denominator: number,
  measure: MeasureText,
): DrawOp[] {
  if (m.points.length < 2) return [];
  const closed = m.kind === 'area' && m.points.length >= 3;
  const ops: DrawOp[] = [];
  if (closed) {
    ops.push({ kind: 'path', segs: polySegs(m.points, true), fill: MEASURE_COLOR, opacity: 0.12 });
  }
  ops.push({
    kind: 'path',
    segs: polySegs(m.points, closed),
    stroke: { color: MEASURE_COLOR, width: PAPER.measureLine, round: true },
  });
  const text = measurementValue(m, sheet.scale, denominator).text;
  const at = closed ? polygonCentroid(m.points) : polylineMidpoint(m.points);
  ops.push(
    ...labelOps(
      at,
      text,
      {
        size: PAPER.measureText,
        textColor: MEASURE_COLOR,
        border: MEASURE_COLOR,
        pointer: !closed,
      },
      measure,
    ),
  );
  return ops;
}

// ---------- cable runs ----------

/** On screen a cable is 2.5 px wide; dash lengths keep their proportion to the line. */
const CABLE_DASH_SCALE = PAPER.cableLine / 2.5;

export function cableOps(
  points: readonly Point[],
  color: string,
  dash: number[] | undefined,
  text: string,
  measure: MeasureText,
): DrawOp[] {
  if (points.length < 2) return [];
  return [
    {
      kind: 'path',
      segs: polySegs(points, false),
      stroke: {
        color,
        width: PAPER.cableLine,
        dash: dash?.map((d) => d * CABLE_DASH_SCALE),
        round: true,
      },
    },
    ...labelOps(
      polylineMidpoint(points),
      text,
      { size: PAPER.cableText, textColor: LABEL_INK, border: color, pointer: true },
      measure,
    ),
  ];
}

// ---------- devices ----------

/**
 * A symbol drawn at `center` (tile or white backing, then the icon), the same
 * way DeviceShapes draws it. `size` overrides the symbol's paper size.
 */
export function symbolOps(
  sym: DrawableSymbol,
  center: Point,
  rotation = 0,
  size = sym.paperSize,
): DrawOp[] {
  const [vx, vy, vw, vh] = sym.viewBox;
  const tile = sym.look.style === 'tile';
  const s = (size * (tile ? TILE.icon : 1)) / Math.max(vw, vh);
  const ink = sym.look.ink;
  const ops: DrawOp[] = [];
  if (tile) {
    ops.push({
      kind: 'path',
      segs: rectSegs(
        { x: center.x - size / 2, y: center.y - size / 2, w: size, h: size },
        size * TILE.corner,
      ),
      fill: sym.look.fill ?? undefined,
      stroke: { color: TILE_INK, width: size * TILE.outline },
    });
  } else {
    // White backing so the symbol reads on top of busy linework.
    ops.push({ kind: 'path', segs: circleSegs(center, size / 2), fill: '#ffffff', opacity: 0.85 });
  }
  // Symbol space → sheet: move the viewBox center to the origin, scale, rotate, place.
  const rad = (rotation * Math.PI) / 180;
  const cos = Math.cos(rad) * s;
  const sin = Math.sin(rad) * s;
  const ox = vx + vw / 2;
  const oy = vy + vh / 2;
  const m: Matrix = [
    cos,
    sin,
    -sin,
    cos,
    center.x - (cos * ox - sin * oy),
    center.y - (sin * ox + cos * oy),
  ];
  for (const sh of sym.shapes) {
    if (sh.kind === 'path') {
      if (!sh.fill && !sh.stroke) continue;
      ops.push({
        kind: 'path',
        segs: transformPath(parseSvgPath(sh.d), m),
        fill: sh.fill ? ink : undefined,
        stroke: sh.stroke ? { color: ink, width: sh.strokeWidth * s, round: true } : undefined,
      });
    } else {
      ops.push({
        kind: 'text',
        text: sh.text,
        at: { x: m[0] * sh.x + m[2] * sh.y + m[4], y: m[1] * sh.x + m[3] * sh.y + m[5] },
        size: sh.fontSize * s,
        bold: sh.bold,
        color: ink,
        align: 'center',
        rotation,
      });
    }
  }
  return ops;
}

export function deviceOps(d: Device, sym: DrawableSymbol | undefined): DrawOp[] {
  const p = d.position;
  if (!sym) {
    return [
      {
        kind: 'path',
        segs: circleSegs(p, 8),
        stroke: { color: MISSING, width: 1, dash: [2, 2] },
      },
      {
        kind: 'text',
        text: '?',
        at: { x: p.x, y: p.y + 7 * 0.3 },
        size: 7,
        bold: false,
        color: MISSING,
        align: 'center',
      },
    ];
  }
  const labels: Extract<DrawOp, { kind: 'text' }>[] = [];
  const tile = sym.look.style === 'tile';
  const color = tile ? TILE_INK : sym.look.ink;
  const half = sym.paperSize / 2;
  const gap = 0.8;
  const base = ATTR_SIZE * baselineOffset(1);
  const top = p.y - half - ATTR_SIZE * 0.55 + base;
  const bottom = p.y + half - ATTR_SIZE * 0.4 + base;
  const attr = (text: string, x: number, y: number, align: 'left' | 'right') => {
    if (text)
      labels.push({
        kind: 'text',
        text,
        at: { x, y },
        size: ATTR_SIZE,
        bold: false,
        color,
        align,
      });
  };
  // Letters never rotate with the symbol, so they stay readable.
  attr(d.attrs.mount, p.x - half - gap, top, 'right');
  attr(d.attrs.tech, p.x + half + gap, top, 'left');
  attr(d.attrs.ref, p.x - half - gap, bottom, 'right');
  attr(d.attrs.tech2, p.x + half + gap, bottom, 'left');
  if (d.tag) {
    const below = d.attrs.ref || d.attrs.tech2 ? ATTR_SIZE * 0.9 : 1.5;
    labels.push({
      kind: 'text',
      text: deviceTagText(d),
      at: { x: p.x, y: p.y + half + below + TAG_SIZE * baselineOffset(1) },
      size: TAG_SIZE,
      bold: true,
      color,
      align: 'center',
    });
  }
  // White boxes under the symbol (they hide plan lines, never the tile), then the symbol,
  // then the letters on top.
  return [
    ...labels.map((l) => ({ ...l, backing: LABEL_BACKING, backingOnly: true })),
    ...symbolOps(sym, p, d.rotation),
    ...labels,
  ];
}

// ---------- schematic pages ----------

/** Ink for the "Also on …" note under a box shown more than once (brand orange). */
export const ALSO_ON_COLOR = '#bf5700';
const SECOND_INK = '#495057';
/** Schematic page border, inset from the paper edge. */
export const FRAME_INSET = 18;

/**
 * A device's box on a schematic page: its symbol tile on the left, then the tag
 * (bold), what it is (manufacturer and model, or the symbol's name) and the room.
 * `note` goes under the box ("Also on Schematic 2").
 */
export function blockOps(
  b: SchematicBlock,
  d: Device | undefined,
  sym: (DrawableSymbol & { name?: string }) | undefined,
  measure: MeasureText,
  note: string | null,
  scale = 1,
): DrawOp[] {
  const ops = blockOpsAtFullSize(b, d, sym, measure, note);
  return scale === 1 ? ops : scaleOps(ops, b.position, scale);
}

function blockOpsAtFullSize(
  b: SchematicBlock,
  d: Device | undefined,
  sym: (DrawableSymbol & { name?: string }) | undefined,
  measure: MeasureText,
  note: string | null,
): DrawOp[] {
  const r = blockRect(b);
  const cy = b.position.y;
  const ops: DrawOp[] = [
    {
      kind: 'path',
      segs: rectSegs(r, BLOCK.corner),
      fill: '#ffffff',
      stroke: { color: TILE_INK, width: BLOCK.line },
    },
  ];
  const tileCenter = { x: r.x + BLOCK.pad + BLOCK.tile / 2, y: cy };
  if (sym) {
    ops.push(...symbolOps(sym, tileCenter, 0, BLOCK.tile));
  } else {
    const t = BLOCK.tile;
    ops.push(
      {
        kind: 'path',
        segs: rectSegs({ x: tileCenter.x - t / 2, y: cy - t / 2, w: t, h: t }, t * TILE.corner),
        stroke: { color: MISSING, width: 0.75, dash: [2, 2] },
      },
      text('?', { x: tileCenter.x, y: cy + 3 }, 9, false, MISSING, 'center'),
    );
  }

  const x = r.x + BLOCK.pad * 2 + BLOCK.tile;
  const maxW = r.x + r.w - BLOCK.pad - x;
  const lines = d ? blockLines(d, sym?.name ?? d.symbolId) : { tag: '?', what: '', room: '' };
  const fit = (t: string, size: number, bold: boolean) =>
    fitText(t, maxW, (u) => measure(u, size, bold));
  // Baselines from the box's middle, so two or three lines sit centered.
  const [tagY, whatY, roomY] = lines.room ? [-7, 3, 12] : [-2.5, 7.5, 0];
  ops.push(
    text(fit(lines.tag, BLOCK.tagSize, true), { x, y: cy + tagY }, BLOCK.tagSize, true, TILE_INK),
    text(
      fit(lines.what, BLOCK.textSize, false),
      { x, y: cy + whatY },
      BLOCK.textSize,
      false,
      TILE_INK,
    ),
  );
  if (lines.room) {
    ops.push(
      text(
        fit(lines.room, BLOCK.roomSize, false),
        { x, y: cy + roomY },
        BLOCK.roomSize,
        false,
        SECOND_INK,
      ),
    );
  }
  if (note) {
    const size = BLOCK.noteSize;
    ops.push(
      text(
        fitText(note, r.w, (u) => measure(u, size, false)),
        { x: r.x, y: r.y + r.h + size + 1.5 },
        size,
        false,
        ALSO_ON_COLOR,
      ),
    );
  }
  return ops.filter((o) => o.kind !== 'text' || o.text);
}

/** `ops` grown or shrunk by `s` about `c`: points, line widths, dashes and text sizes. */
export function scaleOps(ops: readonly DrawOp[], c: Point, s: number): DrawOp[] {
  const pt = (p: Point): Point => ({ x: c.x + (p.x - c.x) * s, y: c.y + (p.y - c.y) * s });
  return ops.map((o): DrawOp => {
    if (o.kind === 'text') return { ...o, at: pt(o.at), size: o.size * s };
    return {
      ...o,
      segs: o.segs.map((g): PathSeg => {
        switch (g.op) {
          case 'Z':
            return g;
          case 'C':
            return { op: 'C', c1: pt(g.c1), c2: pt(g.c2), to: pt(g.to) };
          default:
            return { op: g.op, to: pt(g.to) };
        }
      }),
      stroke: o.stroke && {
        ...o.stroke,
        width: o.stroke.width * s,
        dash: o.stroke.dash?.map((d) => d * s),
      },
    };
  });
}

function text(
  t: string,
  at: Point,
  size: number,
  bold: boolean,
  color: string,
  align: TextAlign = 'left',
): Extract<DrawOp, { kind: 'text' }> {
  return { kind: 'text', text: t, at, size, bold, color, align };
}

/** The title box in a schematic page's bottom-right corner. */
export function titleBoxRect(sheet: Pick<Sheet, 'width' | 'height'>): Rect {
  const w = 216;
  const h = 40;
  return {
    x: sheet.width - FRAME_INSET - w,
    y: sheet.height - FRAME_INSET - h,
    w,
    h,
  };
}

/** A schematic page's border and title box (page name, project, "not to scale"). */
export function schematicFrameOps(
  sheet: Pick<Sheet, 'width' | 'height' | 'name'>,
  projectName: string,
  measure: MeasureText,
): DrawOp[] {
  const i = FRAME_INSET;
  const frame = { x: i, y: i, w: sheet.width - 2 * i, h: sheet.height - 2 * i };
  const t = titleBoxRect(sheet);
  const pad = 8;
  const nts = 'NOT TO SCALE';
  const ntsW = measure(nts, 6, false);
  const maxW = t.w - pad * 2;
  return [
    { kind: 'path', segs: rectSegs(frame), stroke: { color: TILE_INK, width: 0.75 } },
    {
      kind: 'path',
      segs: rectSegs(t),
      fill: '#ffffff',
      stroke: { color: TILE_INK, width: 0.75 },
    },
    text(
      fitText(sheet.name, maxW, (u) => measure(u, 11, true)),
      { x: t.x + pad, y: t.y + 17 },
      11,
      true,
      TILE_INK,
    ),
    text(
      fitText(projectName, maxW - ntsW - pad, (u) => measure(u, 7, false)),
      { x: t.x + pad, y: t.y + 31 },
      7,
      false,
      SECOND_INK,
    ),
    text(nts, { x: t.x + t.w - pad, y: t.y + 31 }, 6, false, SECOND_INK, 'right'),
  ];
}

/** The cable key box: rows of a line sample and the cable's name, above the title box. */
const KEY = { row: 11, head: 14, pad: 6, sample: 22 };

/** Where the cable key sits: right above the title box, as wide, `rows` tall. */
export function cableKeyRect(sheet: Pick<Sheet, 'width' | 'height'>, rows: number): Rect {
  const t = titleBoxRect(sheet);
  const h = KEY.head + rows * KEY.row + KEY.pad - 2;
  return { x: t.x, y: t.y - 6 - h, w: t.w, h };
}

/** The cable types the connections on a page use, in the project's order. */
export function cableTypesOnPage(
  project: {
    connections: readonly Connection[];
    schematicBlocks: readonly SchematicBlock[];
    cableTypes: readonly CableType[];
  },
  sheetId: string,
): CableType[] {
  const used = new Set(connectionsOnPage(project, sheetId).map((c) => c.cableTypeId));
  return project.cableTypes.filter((t) => used.has(t.id));
}

/**
 * The key to a schematic page's lines: a white box above the title box with a
 * sample of each cable's line, its name and its label series. Nothing when the
 * page has no connections.
 */
export function cableKeyOps(
  sheet: Pick<Sheet, 'id' | 'width' | 'height'>,
  project: {
    connections: readonly Connection[];
    schematicBlocks: readonly SchematicBlock[];
    cableTypes: readonly CableType[];
  },
  measure: MeasureText,
): DrawOp[] {
  const types = cableTypesOnPage(project, sheet.id);
  if (!types.length) return [];
  const r = cableKeyRect(sheet, types.length);
  const x = r.x + KEY.pad;
  const ops: DrawOp[] = [
    { kind: 'path', segs: rectSegs(r), fill: '#ffffff', stroke: { color: TILE_INK, width: 1 } },
    text('CABLES', { x, y: r.y + 10 }, 6, true, SECOND_INK),
  ];
  types.forEach((t, i) => {
    const y = r.y + KEY.head + i * KEY.row + 4;
    const series = `${t.labelPrefix}-001…`;
    const seriesW = measure(series, 6, false);
    ops.push(
      {
        kind: 'path',
        segs: polySegs(
          [
            { x, y },
            { x: x + KEY.sample, y },
          ],
          false,
        ),
        stroke: {
          color: t.color,
          width: CONNECTION_LINE * 1.5,
          dash: t.dash?.map((d) => d * CABLE_DASH_SCALE),
          round: true,
        },
      },
      text(
        fitText(t.name, r.w - KEY.pad * 3 - KEY.sample - seriesW - 6, (u) => measure(u, 7, false)),
        { x: x + KEY.sample + 6, y: y + 2.5 },
        7,
        false,
        TILE_INK,
      ),
      text(series, { x: r.x + r.w - KEY.pad, y: y + 2.5 }, 6, false, SECOND_INK, 'right'),
    );
  });
  return ops;
}

/** Line weight of a connection on paper, in points. */
export const CONNECTION_LINE = 1;
const CONNECTION_TEXT = 6;

/**
 * A connection: its right-angle line in the cable type's color and dash, an
 * arrowhead where it enters the "to" box, its label on the middle leg, and the
 * port names (if any) small beside each end. `scale` is the page's box size.
 */
export function connectionOps(
  path: readonly Point[],
  type: Pick<CableType, 'color' | 'dash'> | undefined,
  label: string,
  measure: MeasureText,
  scale = 1,
  ports: { from?: string; to?: string } = {},
  labelAt: Point = connectionLabelPoint(path),
): DrawOp[] {
  if (path.length < 2) return [];
  const color = type?.color ?? SECOND_INK;
  const w = CONNECTION_LINE * scale;
  const tip = path[path.length - 1];
  const prev = path[path.length - 2];
  const len = Math.hypot(tip.x - prev.x, tip.y - prev.y) || 1;
  const ux = (tip.x - prev.x) / len;
  const uy = (tip.y - prev.y) / len;
  // The shaft stops inside the head, so its round cap can't poke past the tip.
  const back = arrowHeadLength(w) * 0.5;
  const shaft = [...path.slice(0, -1), { x: tip.x - ux * back, y: tip.y - uy * back }];
  const ops: DrawOp[] = [
    {
      kind: 'path',
      segs: polySegs(shaft, false),
      stroke: {
        color,
        width: w,
        dash: type?.dash?.map((d) => d * CABLE_DASH_SCALE * scale),
        round: true,
      },
    },
    arrowHeadOp(tip, ux, uy, w, color, 1),
  ];
  for (const end of ['from', 'to'] as const) {
    const name = ports[end]?.trim();
    if (!name) continue;
    // Past the arrowhead at the "to" end; just off the box at the "from" end.
    const along = end === 'to' ? arrowHeadLength(w) + 1.5 * scale : 2 * scale;
    ops.push(
      portTextOp(end === 'from' ? path[0] : tip, endDirection(path, end), name, along, scale),
    );
  }
  if (label) {
    ops.push(
      ...labelOps(
        labelAt,
        label,
        { size: CONNECTION_TEXT * scale, textColor: LABEL_INK, border: color, pointer: false },
        measure,
      ),
    );
  }
  return ops;
}

/** Port name text size on paper at 100%, in points. */
export const PORT_TEXT = 5.5;

/**
 * A port name beside where a line meets its box: above a line that leaves
 * sideways, to the right of one that leaves up or down. `dir` points away
 * from the box.
 */
function portTextOp(at: Point, dir: Point, name: string, along: number, scale: number): DrawOp {
  const size = PORT_TEXT * scale;
  if (Math.abs(dir.x) >= Math.abs(dir.y)) {
    return text(
      name,
      { x: at.x + dir.x * along, y: at.y - 1.5 * scale },
      size,
      false,
      SECOND_INK,
      dir.x > 0 ? 'left' : 'right',
    );
  }
  const y = dir.y > 0 ? at.y + along + size * 0.75 : at.y - along;
  return text(name, { x: at.x + 2 * scale, y }, size, false, SECOND_INK, 'left');
}

/** Every connection on a schematic page (drawn under the boxes), at the page's box size. */
export function connectionsOps(
  project: {
    connections: readonly Connection[];
    schematicBlocks: readonly SchematicBlock[];
    cableTypes: readonly CableType[];
    devices: readonly Device[];
    sheets: readonly Pick<Sheet, 'id' | 'name' | 'width' | 'height'>[];
  },
  sheetId: string,
  measure: MeasureText,
  scale = 1,
): DrawOp[] {
  const { connections: mine, routes, flags } = pageConnections(project, sheetId, scale);
  if (!mine.length) return [];
  const flagOpsList = flags.flatMap((f) =>
    offPageOps(
      f,
      project.devices.find((d) => d.id === f.far.deviceId)?.tag ?? '?',
      project.sheets.find((s) => s.id === f.far.sheetId)?.name ?? '',
      project.cableTypes.find((t) => t.id === f.connection.cableTypeId)?.color ?? SECOND_INK,
      measure,
      scale,
    ),
  );
  // Labels on lines that run side by side would cover each other: slide each
  // along its leg to the first spot that's clear of the ones already placed.
  const placed: Rect[] = [];
  const size = CONNECTION_TEXT * scale;
  const spots = [0.5, 0.35, 0.65, 0.2, 0.8];
  const lineOps = mine.flatMap((c) => {
    const path = routes.get(c.id);
    if (!path) return [];
    const type = project.cableTypes.find((t) => t.id === c.cableTypeId);
    let at = connectionLabelPoint(path);
    if (c.label) {
      const w = measure(c.label, size, true) + size * 0.7;
      const h = size * 1.05 + size * 0.7;
      const boxAt = (p: Point): Rect => ({ x: p.x - w / 2, y: p.y - h / 2, w, h });
      const clear = (r: Rect) =>
        !placed.some(
          (q) => r.x < q.x + q.w && q.x < r.x + r.w && r.y < q.y + q.h && q.y < r.y + r.h,
        );
      at = spots.map((t) => connectionLabelPoint(path, t)).find((p) => clear(boxAt(p))) ?? at;
      placed.push(boxAt(at));
    }
    return connectionOps(
      path,
      type,
      c.label,
      measure,
      scale,
      { from: c.fromPort, to: c.toPort },
      at,
    );
  });
  return [...lineOps, ...flagOpsList];
}

/**
 * An off-page flag: a white tag pointing the way the signal goes (away from
 * its box when the line leaves the page, toward it when it arrives), with the
 * far box's tag and its page's name.
 */
export function offPageOps(
  f: OffPageFlag,
  farTag: string,
  farPage: string,
  color: string,
  measure: MeasureText,
  scale = 1,
): DrawOp[] {
  const r = f.rect;
  const nearCenter = f.near.position.x;
  const rightOfBox = r.x > nearCenter;
  // Points right when the signal goes right (leaving to the right, or arriving from the left).
  const pointsRight = rightOfBox === (f.end === 'to');
  const tip = Math.min(r.h / 2, 8 * scale);
  const pts = pointsRight
    ? [
        { x: r.x, y: r.y },
        { x: r.x + r.w - tip, y: r.y },
        { x: r.x + r.w, y: r.y + r.h / 2 },
        { x: r.x + r.w - tip, y: r.y + r.h },
        { x: r.x, y: r.y + r.h },
      ]
    : [
        { x: r.x + tip, y: r.y },
        { x: r.x + r.w, y: r.y },
        { x: r.x + r.w, y: r.y + r.h },
        { x: r.x + tip, y: r.y + r.h },
        { x: r.x, y: r.y + r.h / 2 },
      ];
  const left = r.x + (pointsRight ? 4 : tip + 2) * scale;
  const maxW = r.w - tip - 6 * scale;
  const tagSize = 7 * scale;
  const pageSize = 5.5 * scale;
  return [
    {
      kind: 'path',
      segs: polySegs(pts, true),
      fill: '#ffffff',
      stroke: { color, width: 1 * scale },
    },
    text(
      fitText(`${f.end === 'to' ? 'To' : 'From'} ${farTag}`, maxW, (u) =>
        measure(u, tagSize, true),
      ),
      { x: left, y: r.y + r.h / 2 - 1 * scale },
      tagSize,
      true,
      TILE_INK,
    ),
    text(
      fitText(farPage, maxW, (u) => measure(u, pageSize, false)),
      { x: left, y: r.y + r.h / 2 + 7 * scale },
      pageSize,
      false,
      SECOND_INK,
    ),
  ];
}

/** Frame line colors: a rack in charcoal, a room in gray. */
const RACK_INK = '#22272e';
const ROOM_INK = '#868e96';

/**
 * A room or rack frame: its outline (a rack solid, a room dashed) and, on the
 * title band, the kind in small capitals and the name.
 */
export function frameOps(
  frame: Pick<SchematicFrame, 'kind' | 'name'>,
  r: Rect,
  measure: MeasureText,
  scale = 1,
): DrawOp[] {
  const rack = frame.kind === 'rack';
  const ink = rack ? RACK_INK : ROOM_INK;
  const kind = rack ? 'RACK' : 'ROOM';
  const kindSize = 5 * scale;
  const nameSize = 7.5 * scale;
  const x = r.x + 6 * scale;
  const y = r.y + 10 * scale;
  const nameX = x + measure(kind, kindSize, true) + 4 * scale;
  const ops: DrawOp[] = [
    {
      kind: 'path',
      segs: rectSegs(r, 4 * scale),
      stroke: {
        color: ink,
        width: (rack ? 1 : 0.75) * scale,
        dash: rack ? undefined : [4 * scale, 3 * scale],
      },
    },
    text(kind, { x, y }, kindSize, true, ink),
    text(
      fitText(frame.name, r.x + r.w - 6 * scale - nameX, (u) => measure(u, nameSize, true)),
      { x: nameX, y },
      nameSize,
      true,
      TILE_INK,
    ),
  ];
  return ops.filter((o) => o.kind !== 'text' || o.text);
}

/** Every frame on a schematic page (drawn first, under lines and boxes). */
export function framesOps(
  project: {
    schematicFrames: readonly SchematicFrame[];
    schematicBlocks: readonly SchematicBlock[];
    devices: readonly Device[];
  },
  sheetId: string,
  measure: MeasureText,
  scale = 1,
): DrawOp[] {
  return framesOnPage(project, sheetId, scale).flatMap(({ frame, rect }) =>
    frameOps(frame, rect, measure, scale),
  );
}

/** Every block on a schematic page, with its "Also on …" note where it applies. */
export function blocksOps(
  project: {
    devices: readonly Device[];
    schematicBlocks: readonly SchematicBlock[];
    sheets: readonly Sheet[];
  },
  sheetId: string,
  symbols: SymbolSource,
  measure: MeasureText,
): DrawOp[] {
  const ops: DrawOp[] = [];
  const scale = schematicScale(project.sheets.find((s) => s.id === sheetId));
  for (const b of project.schematicBlocks) {
    if (b.sheetId !== sheetId) continue;
    const d = project.devices.find((x) => x.id === b.deviceId);
    const note = alsoOnText(b, project.schematicBlocks, project.sheets);
    ops.push(...blockOps(b, d, d && symbols(d.symbolId), measure, note, scale));
  }
  return ops;
}

// ---------- a whole sheet ----------

/** Everything on one sheet, in the overlay's drawing order. */
export function sheetOps(
  project: Project,
  sheet: Sheet,
  symbols: SymbolSource,
  measure: MeasureText,
): DrawOp[] {
  const on = <T extends { sheetId: string }>(xs: readonly T[]) =>
    xs.filter((x) => x.sheetId === sheet.id);
  const ops: DrawOp[] = [];
  if (isSchematic(sheet)) {
    // Head-end gear lives on schematic pages as devices too, but is drawn only as its blocks.
    ops.push(...schematicFrameOps(sheet, project.name, measure));
    ops.push(...framesOps(project, sheet.id, measure, schematicScale(sheet)));
    for (const m of on(project.markups)) ops.push(...markupOps(m));
    ops.push(...connectionsOps(project, sheet.id, measure, schematicScale(sheet)));
    ops.push(...blocksOps(project, sheet.id, symbols, measure));
    ops.push(...cableKeyOps(sheet, project, measure));
    return ops;
  }
  for (const m of on(project.markups)) ops.push(...markupOps(m));
  for (const m of on(project.measurements)) {
    ops.push(...measurementOps(m, sheet, project.settings.lengthDenominator, measure));
  }
  for (const r of on(project.cableRuns)) {
    const type = project.cableTypes.find((t) => t.id === r.cableTypeId);
    ops.push(
      ...cableOps(
        r.points,
        type?.color ?? '#495057',
        type?.dash,
        runLabel(r, sheet.scale),
        measure,
      ),
    );
  }
  for (const d of on(project.devices)) ops.push(...deviceOps(d, symbols(d.symbolId)));
  return ops;
}

/** Whether a sheet has anything drawn on it. */
export function sheetHasMarkup(project: Project, sheetId: string): boolean {
  const has = (xs: readonly { sheetId: string }[]) => xs.some((x) => x.sheetId === sheetId);
  return (
    has(project.schematicBlocks) ||
    has(project.devices) ||
    has(project.cableRuns) ||
    has(project.markups) ||
    has(project.measurements)
  );
}

/** A small boxed note in the sheet's bottom-left corner (away from the title block). */
export function cornerNoteOps(sheet: Sheet, text: string, measure: MeasureText): DrawOp[] {
  const size = 8;
  const w = measure(text, size, true) + size * 0.7;
  // Inside the border on schematic pages.
  const inset = isSchematic(sheet)
    ? FRAME_INSET + 8
    : Math.min(24, sheet.width * 0.02, sheet.height * 0.02);
  return labelOps(
    { x: inset + w / 2, y: sheet.height - inset - size * 0.875 },
    text,
    { size, textColor: LABEL_INK, border: LABEL_INK, pointer: false },
    measure,
  );
}
