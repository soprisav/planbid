/**
 * The markup layer (Konva), drawn over the PDF. Shapes are positioned in sheet
 * space inside a group that carries the view transform; line widths and labels
 * stay a constant size on screen.
 */

import { Circle, Group, Label, Layer, Line, Stage, Tag, Text } from 'react-konva';
import { midpoint, type Point } from '../core/geometry';
import type { Size, View } from '../core/viewport';
import { measurementValue } from '../model/measure';
import type { Measurement, Sheet } from '../model/types';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { constrainPoint } from '../tools/pointTools';

const COLORS = {
  measure: '#0b6bcb',
  selected: '#e8590c',
  calibrate: '#c2255c',
};

interface Props {
  sheet: Sheet;
  view: View;
  size: Size;
  shiftHeld: boolean;
}

export function OverlayLayer({ sheet, view, size, shiftHeld }: Props) {
  const measurements = useProjectStore((s) => s.project?.measurements);
  const denominator = useProjectStore((s) => s.project?.settings.lengthDenominator ?? 8);
  const tool = useUiStore((s) => s.tool);
  const draft = useUiStore((s) => s.draft);
  const cursor = useUiStore((s) => s.cursor);
  const selectedId = useUiStore((s) => s.selectedId);
  const pending = useUiStore((s) => s.pendingCalibration);

  const onSheet = (measurements ?? []).filter((m) => m.sheetId === sheet.id);
  const k = 1 / view.zoom; // converts screen pixels to sheet points

  // Rubber band from the first point to the cursor.
  let preview: { a: Point; b: Point; color: string; text: string } | null = null;
  if (draft.length === 1 && cursor) {
    const b = constrainPoint(cursor, shiftHeld);
    const color = tool === 'calibrate' ? COLORS.calibrate : COLORS.measure;
    const text =
      tool === 'calibrate'
        ? 'Calibrate'
        : measurementValue(
            { id: '', sheetId: sheet.id, kind: 'length', points: [draft[0], b] },
            sheet.scale,
            denominator,
          ).text;
    preview = { a: draft[0], b, color, text };
  }

  return (
    <Stage className="overlay-layer" width={size.width} height={size.height} listening={false}>
      <Layer>
        <Group x={view.x} y={view.y} scaleX={view.zoom} scaleY={view.zoom}>
          {onSheet.map((m) => (
            <MeasurementShape
              key={m.id}
              m={m}
              k={k}
              color={m.id === selectedId ? COLORS.selected : COLORS.measure}
              text={measurementValue(m, sheet.scale, denominator).text}
            />
          ))}
          {pending && pending.sheetId === sheet.id && (
            <Segment a={pending.a} b={pending.b} k={k} color={COLORS.calibrate} text="Calibrate" />
          )}
          {draft.length === 1 && !preview && <Tick p={draft[0]} k={k} color={COLORS.measure} />}
          {preview && <Segment {...preview} k={k} dashed />}
        </Group>
      </Layer>
    </Stage>
  );
}

function MeasurementShape({
  m,
  k,
  color,
  text,
}: {
  m: Measurement;
  k: number;
  color: string;
  text: string;
}) {
  if (m.points.length < 2) return null;
  return (
    <Segment a={m.points[0]} b={m.points[m.points.length - 1]} k={k} color={color} text={text} />
  );
}

function Tick({ p, k, color }: { p: Point; k: number; color: string }) {
  return (
    <Circle
      x={p.x}
      y={p.y}
      radius={4 * k}
      stroke={color}
      strokeWidth={2}
      strokeScaleEnabled={false}
      fill="white"
    />
  );
}

function Segment({
  a,
  b,
  k,
  color,
  text,
  dashed,
}: {
  a: Point;
  b: Point;
  k: number;
  color: string;
  text: string;
  dashed?: boolean;
}) {
  const mid = midpoint(a, b);
  return (
    <>
      <Line
        points={[a.x, a.y, b.x, b.y]}
        stroke={color}
        strokeWidth={2}
        strokeScaleEnabled={false}
        dash={dashed ? [8 * k, 5 * k] : undefined}
      />
      <Tick p={a} k={k} color={color} />
      <Tick p={b} k={k} color={color} />
      <Label x={mid.x} y={mid.y} scaleX={k} scaleY={k}>
        <Tag
          fill="white"
          stroke={color}
          strokeWidth={1}
          cornerRadius={3}
          pointerDirection="down"
          pointerWidth={8}
          pointerHeight={5}
        />
        <Text
          text={text}
          fontSize={13}
          fontStyle="bold"
          fill={color}
          padding={4}
          fontFamily="system-ui, sans-serif"
        />
      </Label>
    </>
  );
}
