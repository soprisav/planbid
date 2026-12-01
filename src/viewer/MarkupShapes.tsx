/**
 * Markups drawn on the sheet. Line weights and text sizes are in points on
 * paper, so they grow and shrink with the drawing as you zoom (and will print
 * as drawn). Only the selection dots stay a constant size on screen.
 */

import { memo } from 'react';
import { Arrow, Circle, Line, Path, Rect, Text } from 'react-konva';
import { cloudArcSize, cloudPath, TEXT_LINE_HEIGHT } from '../core/shapes';
import { markupHandles, textMarkupBounds } from '../model/markup';
import type { Markup } from '../model/types';
import { COLORS } from './colors';

export const MarkupShapes = memo(function MarkupShapes({
  markups,
  zoom,
  selectedId,
  hiddenId,
}: {
  markups: readonly Markup[];
  zoom: number;
  selectedId: string | null;
  /** A text markup currently open in the text editor (drawn by the editor instead). */
  hiddenId?: string | null;
}) {
  return (
    <>
      {markups.map((m) =>
        m.id === hiddenId ? null : (
          <MarkupShape key={m.id} m={m} zoom={zoom} selected={m.id === selectedId} />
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
  const dash = dashed ? [8 * k, 5 * k] : undefined;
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
    case 'arrow': {
      const head = 4 + strokeWidth * 3;
      shape = (
        <Arrow
          points={[m.points[0].x, m.points[0].y, m.points[1].x, m.points[1].y]}
          stroke={stroke}
          fill={stroke}
          strokeWidth={strokeWidth}
          pointerLength={head}
          pointerWidth={head * 0.8}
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
    case 'text':
      shape = (
        <Text
          x={m.position.x}
          y={m.position.y}
          text={m.text}
          fontSize={m.fontSize}
          lineHeight={TEXT_LINE_HEIGHT}
          fontFamily="Helvetica, Arial, sans-serif"
          fill={stroke}
          opacity={opacity}
        />
      );
      break;
  }
  return (
    <>
      {shape}
      {selected && <Selection m={m} k={k} />}
    </>
  );
}

function Selection({ m, k }: { m: Markup; k: number }) {
  const handles = markupHandles(m);
  // Text has no dots; outline it so you can see what's selected.
  const box = m.kind === 'text' ? textMarkupBounds(m) : null;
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
