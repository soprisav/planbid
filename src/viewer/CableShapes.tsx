/**
 * Cable runs drawn on the sheet: a line in the cable type's color and dash,
 * with a label ("D-001 · 42'") at the middle of the run. Line widths and
 * labels stay a constant size on screen so runs read at any zoom.
 */

import { memo } from 'react';
import { Circle, Label, Line, Tag, Text } from 'react-konva';
import { polylineMidpoint, type Point } from '../core/geometry';
import { runLabel } from '../model/cable';
import type { CableRun, CableType, SheetScale } from '../model/types';
import { COLORS } from './colors';

export const CableShapes = memo(function CableShapes({
  runs,
  types,
  scale,
  zoom,
  selectedIds,
}: {
  runs: readonly CableRun[];
  types: readonly CableType[];
  scale: SheetScale | null;
  zoom: number;
  selectedIds: readonly string[];
}) {
  return (
    <>
      {runs.map((r) => {
        const type = types.find((t) => t.id === r.cableTypeId);
        return (
          <CableLine
            key={r.id}
            points={r.points}
            color={type?.color ?? '#495057'}
            dash={type?.dash}
            zoom={zoom}
            selected={selectedIds.includes(r.id)}
            text={runLabel(r, scale)}
          />
        );
      })}
    </>
  );
});

export function CableLine({
  points,
  color,
  dash,
  zoom,
  selected,
  text,
  draft,
}: {
  points: readonly Point[];
  color: string;
  dash?: number[];
  zoom: number;
  selected: boolean;
  text: string | null;
  draft?: boolean;
}) {
  if (points.length === 0) return null;
  const k = 1 / zoom;
  const flat = points.flatMap((p) => [p.x, p.y]);
  const mid = polylineMidpoint(points);
  return (
    <>
      {selected && points.length > 1 && (
        // Halo so the selected run stands out from its neighbours.
        <Line
          points={flat}
          stroke={COLORS.selected}
          strokeWidth={7}
          opacity={0.35}
          strokeScaleEnabled={false}
          lineCap="round"
          lineJoin="round"
        />
      )}
      {points.length > 1 && (
        <Line
          points={flat}
          stroke={color}
          strokeWidth={2.5}
          strokeScaleEnabled={false}
          lineCap="round"
          lineJoin="round"
          dash={(draft ? [6, 4] : dash)?.map((d) => d * k)}
        />
      )}
      {(selected || draft) &&
        points.map((p, i) => (
          <Circle
            key={i}
            x={p.x}
            y={p.y}
            radius={(selected ? 6 : 3.5) * k}
            stroke={selected ? COLORS.selected : color}
            strokeWidth={2}
            strokeScaleEnabled={false}
            fill="white"
          />
        ))}
      {text && points.length > 1 && (
        <Label x={mid.x} y={mid.y} scaleX={k} scaleY={k}>
          <Tag
            fill="white"
            stroke={color}
            strokeWidth={1.5}
            cornerRadius={3}
            pointerDirection="down"
            pointerWidth={7}
            pointerHeight={4}
          />
          <Text
            text={text}
            fontSize={11}
            fontStyle="bold"
            // Dark text: some cable colors (yellow, light orange) are too faint for small text.
            fill="#1d232b"
            padding={3}
            fontFamily="system-ui, sans-serif"
          />
        </Label>
      )}
    </>
  );
}
