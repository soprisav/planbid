/**
 * Markups drawn on the sheet. Line weights and text sizes are in points on
 * paper, so they grow and shrink with the drawing as you zoom (and will print
 * as drawn). Only the selection dots stay a constant size on screen.
 */

import { memo } from 'react';
import { Arrow, Circle, Ellipse, Group, Line, Path, Rect, Text } from 'react-konva';
import {
  cloudArcSize,
  cloudPath,
  cloudPolygonPath,
  TEXT_LINE_HEIGHT,
  type Rect as Box,
} from '../core/shapes';
import {
  arrowHeadLength,
  arrowHeads,
  calloutLeaderStart,
  dashPattern,
  penBounds,
  markupFill,
  markupHandles,
  TEXT_BOX_BORDER,
  textBoxRect,
  textMarkupBounds,
  withAlpha,
} from '../model/markup';
import type { Markup } from '../model/types';
import { COLORS } from './colors';

export const MarkupShapes = memo(function MarkupShapes({
  markups,
  zoom,
  selectedIds,
  hiddenId,
}: {
  markups: readonly Markup[];
  zoom: number;
  selectedIds: readonly string[];
  /** A text markup currently open in the text editor (drawn by the editor instead). */
  hiddenId?: string | null;
}) {
  return (
    <>
      {markups.map((m) =>
        m.id === hiddenId ? null : (
          <MarkupShape key={m.id} m={m} zoom={zoom} selected={selectedIds.includes(m.id)} />
        ),
      )}
    </>
  );
});

export function MarkupShape({
  m,
  zoom,
  selected,
  dashed,
}: {
  m: Markup;
  zoom: number;
  selected: boolean;
  dashed?: boolean;
}) {
  const k = 1 / zoom;
  const { stroke, strokeWidth, opacity } = m.style;
  // The markup's own pattern; a draft preview with a solid style is dashed so it reads as a draft.
  const dash = dashPattern(m.style) ?? (dashed ? [8 * k, 5 * k] : undefined);
  const cap = m.style.dash === 'dotted' ? 'round' : undefined;
  const fill = markupFill(m);
  const fillColor = fill ? withAlpha(fill.color, fill.opacity) : undefined;
  let shape: React.ReactNode;
  switch (m.kind) {
    case 'line':
      shape = (
        <Line
          points={[m.points[0].x, m.points[0].y, m.points[1].x, m.points[1].y]}
          stroke={stroke}
          strokeWidth={strokeWidth}
          lineCap="round"
          opacity={opacity}
          dash={dash}
        />
      );
      break;
    case 'pen':
      shape = (
        <Line
          points={m.points.flatMap((q) => [q.x, q.y])}
          stroke={stroke}
          strokeWidth={strokeWidth}
          lineCap="round"
          lineJoin="round"
          opacity={opacity}
          dash={dash}
        />
      );
      break;
    case 'arrow': {
      const heads = arrowHeads(m.style);
      const head = arrowHeadLength(strokeWidth);
      shape = (
        <Arrow
          points={[m.points[0].x, m.points[0].y, m.points[1].x, m.points[1].y]}
          stroke={stroke}
          fill={stroke}
          strokeWidth={strokeWidth}
          pointerLength={head}
          pointerWidth={head * 0.8}
          pointerAtBeginning={heads === 'both'}
          pointerAtEnding={heads !== 'none'}
          lineCap="round"
          lineJoin="round"
          opacity={opacity}
          dash={dash}
        />
      );
      break;
    }
    case 'rect':
      shape = (
        <Rect
          x={m.rect.x}
          y={m.rect.y}
          width={m.rect.w}
          height={m.rect.h}
          stroke={stroke}
          strokeWidth={strokeWidth}
          fill={fillColor}
          lineCap={cap}
          lineJoin={cap}
          opacity={opacity}
          dash={dash}
        />
      );
      break;
    case 'ellipse':
      shape = (
        <Ellipse
          x={m.rect.x + m.rect.w / 2}
          y={m.rect.y + m.rect.h / 2}
          radiusX={m.rect.w / 2}
          radiusY={m.rect.h / 2}
          stroke={stroke}
          strokeWidth={strokeWidth}
          fill={fillColor}
          lineCap={cap}
          opacity={opacity}
          dash={dash}
        />
      );
      break;
    case 'polycloud':
      shape = (
        <Path
          data={cloudPolygonPath(m.points, cloudArcSize(strokeWidth))}
          stroke={stroke}
          strokeWidth={strokeWidth}
          fill={fillColor}
          lineCap={cap}
          lineJoin="round"
          opacity={opacity}
          dash={dash}
        />
      );
      break;
    case 'cloud':
      shape = (
        <Path
          data={cloudPath(m.rect, cloudArcSize(strokeWidth))}
          stroke={stroke}
          strokeWidth={strokeWidth}
          fill={fillColor}
          lineCap={cap}
          lineJoin="round"
          opacity={opacity}
          dash={dash}
        />
      );
      break;
    case 'highlight':
      shape = (
        <Rect
          x={m.rect.x}
          y={m.rect.y}
          width={m.rect.w}
          height={m.rect.h}
          fill={m.style.fill ?? stroke}
          opacity={opacity}
        />
      );
      break;
    case 'text': {
      const box = m.style.boxed ? textBoxRect(m) : null;
      shape = (
        <Group opacity={opacity}>
          {box && (
            <Rect
              x={box.x}
              y={box.y}
              width={box.w}
              height={box.h}
              fill="white"
              stroke={stroke}
              strokeWidth={TEXT_BOX_BORDER}
            />
          )}
          <Text
            x={m.position.x}
            y={m.position.y}
            text={m.text}
            fontSize={m.fontSize}
            lineHeight={TEXT_LINE_HEIGHT}
            fontFamily="Helvetica, Arial, sans-serif"
            fontStyle={m.style.bold ? 'bold' : 'normal'}
            fill={stroke}
          />
        </Group>
      );
      break;
    }
    case 'callout': {
      const box = textBoxRect(m);
      const start = calloutLeaderStart(box, m.tip);
      const head = arrowHeadLength(strokeWidth);
      shape = (
        <Group opacity={opacity}>
          {start && (
            <Arrow
              points={[start.x, start.y, m.tip.x, m.tip.y]}
              stroke={stroke}
              fill={stroke}
              strokeWidth={strokeWidth}
              pointerLength={head}
              pointerWidth={head * 0.8}
              lineCap="round"
              lineJoin="round"
              dash={dash}
            />
          )}
          <Rect
            x={box.x}
            y={box.y}
            width={box.w}
            height={box.h}
            fill="white"
            stroke={stroke}
            strokeWidth={strokeWidth}
            lineCap={cap}
            lineJoin={cap}
            dash={dash}
          />
          <Text
            x={m.position.x}
            y={m.position.y}
            text={m.text}
            fontSize={m.fontSize}
            lineHeight={TEXT_LINE_HEIGHT}
            fontFamily="Helvetica, Arial, sans-serif"
            fontStyle={m.style.bold ? 'bold' : 'normal'}
            fill={stroke}
          />
        </Group>
      );
      break;
    }
  }
  return (
    <>
      {shape}
      {selected && <Selection m={m} k={k} />}
    </>
  );
}

function growRect(r: Box, d: number): Box {
  return { x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d };
}

function Selection({ m, k }: { m: Markup; k: number }) {
  const handles = markupHandles(m);
  // Text and pen strokes have no dots; outline them so you can see what's selected.
  const box =
    m.kind === 'text'
      ? m.style.boxed
        ? textBoxRect(m)
        : textMarkupBounds(m)
      : m.kind === 'callout'
        ? textBoxRect(m)
        : m.kind === 'pen'
          ? growRect(penBounds(m), m.style.strokeWidth / 2)
          : null;
  return (
    <>
      {box && (
        <Rect
          x={box.x - 2 * k}
          y={box.y - 2 * k}
          width={box.w + 4 * k}
          height={box.h + 4 * k}
          stroke={COLORS.selected}
          strokeWidth={1.5}
          strokeScaleEnabled={false}
          dash={[6 * k, 4 * k]}
        />
      )}
      {handles.map((p, i) => (
        <Circle
          key={i}
          x={p.x}
          y={p.y}
          radius={6 * k}
          stroke={COLORS.selected}
          strokeWidth={2}
          strokeScaleEnabled={false}
          fill="white"
        />
      ))}
    </>
  );
}
