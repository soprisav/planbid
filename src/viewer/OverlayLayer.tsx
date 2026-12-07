/**
 * The markup layer (Konva), drawn over the PDF. Shapes are positioned in sheet
 * space inside a group that carries the view transform; line widths, dots and
 * labels stay a constant size on screen.
 */

import { memo, useMemo } from 'react';
import { Circle, Group, Label, Layer, Line, Stage, Tag, Text } from 'react-konva';
import { polygonCentroid, polylineMidpoint, type Point } from '../core/geometry';
import type { Size, View } from '../core/viewport';
import { measurementValue } from '../model/measure';
import type { Measurement, MeasurementKind, Sheet } from '../model/types';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { constrainPoint } from '../tools/drawTools';
import { draftMarkup, draftMarkupBetween, penPreview, polyCloudPreview } from '../tools/markupTool';
import { activeCableType } from '../tools/drawTools';
import { formatFeetRoundedUp, cableFootage } from '../core/cable';
import { CableLine, CableShapes } from './CableShapes';
import { COLORS } from './colors';
import { DeviceShapes } from './DeviceShapes';
import {
  BlockShapes,
  CableKey,
  ConnectionShapes,
  FrameShapes,
  SchematicFrame,
} from './SchematicShapes';
import { blockRect, isSchematic, schematicScale } from '../model/schematic';
import { MarkupShape, MarkupShapes } from './MarkupShapes';

interface Props {
  sheet: Sheet;
  view: View;
  size: Size;
  shiftHeld: boolean;
}

const NONE: never[] = [];

const KIND_FOR_TOOL: Record<string, MeasurementKind> = {
  length: 'length',
  calibrate: 'length',
  polyline: 'polyline',
  area: 'area',
};

export function OverlayLayer({ sheet, view, size, shiftHeld }: Props) {
  const measurements = useProjectStore((s) => s.project?.measurements);
  const devices = useProjectStore((s) => s.project?.devices);
  const markups = useProjectStore((s) => s.project?.markups);
  const cableRuns = useProjectStore((s) => s.project?.cableRuns);
  const cableTypes = useProjectStore((s) => s.project?.cableTypes);
  const blocks = useProjectStore((s) => s.project?.schematicBlocks);
  const connections = useProjectStore((s) => s.project?.connections);
  const frames = useProjectStore((s) => s.project?.schematicFrames);
  const connectFromId = useUiStore((s) => s.connectFromId);
  const sheets = useProjectStore((s) => s.project?.sheets);
  const projectName = useProjectStore((s) => s.project?.name ?? '');
  const settings = useProjectStore((s) => s.project?.settings);
  useUiStore((s) => s.activeCableTypeId); // re-render the preview when the type changes
  const editingTextId = useUiStore((s) => s.textEdit?.markupId ?? null);
  const textEdit = useUiStore((s) => s.textEdit);
  // Re-render the preview when the markup style or kind changes mid-draw.
  useUiStore((s) => s.markupDefaults);
  const markupKind = useUiStore((s) => s.markupKind);
  const denominator = useProjectStore((s) => s.project?.settings.lengthDenominator ?? 8);
  const tool = useUiStore((s) => s.tool);
  const draft = useUiStore((s) => s.draft);
  const cursor = useUiStore((s) => s.cursor);
  const selectedIds = useUiStore((s) => s.selectedIds);
  const pending = useUiStore((s) => s.pendingCalibration);

  // Stable per-sheet lists: they only change when the project does, so the
  // memoized shape layers below skip re-rendering while you pan.
  const onSheet = useOnSheet(measurements, sheet.id);
  const markupsOnSheet = useOnSheet(markups, sheet.id);
  const runsOnSheet = useOnSheet(cableRuns, sheet.id);
  const devicesOnSheet = useOnSheet(devices, sheet.id);
  const blocksOnSheet = useOnSheet(blocks, sheet.id);
  const framesOnSheet = useOnSheet(frames, sheet.id);
  const schematic = isSchematic(sheet);
  const boxScale = schematicScale(sheet);
  const k = 1 / view.zoom; // converts screen pixels to sheet points
  const value = (kind: MeasurementKind, points: Point[]) =>
    measurementValue({ id: '', sheetId: sheet.id, kind, points }, sheet.scale, denominator).text;

  // The shape being drawn, plus a rubber band to the cursor.
  let preview: React.ReactNode = null;
  const connectFrom = blocksOnSheet.find((b) => b.id === connectFromId);
  if (tool === 'cable' && schematic) {
    // Connecting: the box it starts from is outlined; a dashed line follows the pointer.
    const type = activeCableType();
    const color = type?.color ?? COLORS.measure;
    if (connectFrom) {
      const r = blockRect(connectFrom, boxScale);
      preview = (
        <>
          <Line
            points={[
              r.x - 3,
              r.y - 3,
              r.x + r.w + 3,
              r.y - 3,
              r.x + r.w + 3,
              r.y + r.h + 3,
              r.x - 3,
              r.y + r.h + 3,
            ]}
            closed
            stroke={color}
            strokeWidth={2}
            strokeScaleEnabled={false}
          />
          {cursor && (
            <Line
              points={[connectFrom.position.x, connectFrom.position.y, cursor.x, cursor.y]}
              stroke={color}
              strokeWidth={2}
              strokeScaleEnabled={false}
              dash={[6 * k, 4 * k]}
            />
          )}
        </>
      );
    }
  } else if (tool === 'cable' && draft.length > 0) {
    const type = activeCableType();
    const points = cursor ? [...draft, constrainPoint(cursor, shiftHeld)] : draft;
    // Running total as you draw, with the default allowances.
    const f =
      sheet.scale && settings && points.length > 1
        ? cableFootage(points, sheet.scale.realInchesPerPoint, {
            slackPercent: settings.defaultSlackPercent,
            endAllowanceFt: settings.defaultEndAllowanceFt,
            quantity: 1,
          })
        : null;
    preview = (
      <CableLine
        points={points}
        color={type?.color ?? COLORS.measure}
        zoom={view.zoom}
        selected={false}
        draft
        text={f ? formatFeetRoundedUp(f.total) : null}
      />
    );
  } else if (textEdit?.tip && textEdit.sheetId === sheet.id) {
    // Typing a new callout: show where its arrow will point.
    const m = draftMarkupBetween(sheet.id, textEdit.position, textEdit.tip);
    preview = m && <MarkupShape m={m} zoom={view.zoom} selected={false} dashed />;
  } else if (tool === 'markup' && markupKind === 'pen') {
    const m = penPreview(sheet.id, draft);
    preview = m && <MarkupShape m={m} zoom={view.zoom} selected={false} />;
  } else if (tool === 'markup' && markupKind === 'polycloud' && draft.length > 0) {
    const cloud = polyCloudPreview(sheet.id, draft, cursor, shiftHeld);
    const guide = cloud?.kind === 'polycloud' ? cloud.points : cursor ? [...draft, cursor] : draft;
    preview = (
      <>
        {cloud && <MarkupShape m={cloud} zoom={view.zoom} selected={false} dashed />}
        {/* The corners clicked so far; the first one is bigger once clicking it would close. */}
        <Line
          points={guide.flatMap((q) => [q.x, q.y])}
          stroke={COLORS.selected}
          strokeWidth={1}
          strokeScaleEnabled={false}
          dash={[4 * k, 4 * k]}
        />
        {draft.map((q, i) => (
          <Dot key={i} p={q} k={k} color={COLORS.selected} large={i === 0 && draft.length >= 3} />
        ))}
      </>
    );
  } else if (tool === 'markup' && draft.length > 0) {
    const m = cursor ? draftMarkup(sheet.id, draft[0], cursor, shiftHeld) : null;
    preview = (
      <>
        {m && <MarkupShape m={m} zoom={view.zoom} selected={false} dashed />}
        <Dot p={draft[0]} k={k} color={COLORS.selected} large={false} />
      </>
    );
  } else if (draft.length > 0) {
    const kind = KIND_FOR_TOOL[tool] ?? 'length';
    const points = cursor ? [...draft, constrainPoint(cursor, shiftHeld)] : draft;
    const color = tool === 'calibrate' ? COLORS.calibrate : COLORS.measure;
    const enough = kind === 'area' ? points.length >= 3 : points.length >= 2;
    preview = (
      <Shape
        points={points}
        closed={kind === 'area'}
        k={k}
        color={color}
        text={enough ? (tool === 'calibrate' ? 'Calibrate' : value(kind, points)) : null}
        dashed
        handles="small"
      />
    );
  }

  return (
    <Stage className="overlay-layer" width={size.width} height={size.height} listening={false}>
      <Layer>
        <Group x={view.x} y={view.y} scaleX={view.zoom} scaleY={view.zoom}>
          {schematic && <SchematicFrame sheet={sheet} projectName={projectName} />}
          <MarkupShapes
            markups={markupsOnSheet}
            zoom={view.zoom}
            selectedIds={selectedIds}
            hiddenId={editingTextId}
          />
          <MeasurementShapes
            measurements={onSheet}
            sheet={sheet}
            denominator={denominator}
            zoom={view.zoom}
            selectedIds={selectedIds}
          />
          <CableShapes
            runs={runsOnSheet}
            types={cableTypes ?? []}
            scale={sheet.scale}
            zoom={view.zoom}
            selectedIds={selectedIds}
          />
          {schematic && (
            <FrameShapes
              sheetId={sheet.id}
              frames={framesOnSheet}
              blocks={blocksOnSheet}
              devices={devices ?? NONE}
              scale={boxScale}
              zoom={view.zoom}
              selectedIds={selectedIds}
            />
          )}
          {schematic && (
            <ConnectionShapes
              sheetId={sheet.id}
              connections={connections ?? NONE}
              blocks={blocks ?? NONE}
              devices={devices ?? NONE}
              sheets={sheets ?? NONE}
              cableTypes={cableTypes ?? NONE}
              selectedIds={selectedIds}
              scale={boxScale}
            />
          )}
          {schematic ? (
            // Head-end gear lives on this page as devices, but is drawn only as its boxes.
            <BlockShapes
              blocks={blocksOnSheet}
              allBlocks={blocks ?? NONE}
              devices={devices ?? NONE}
              sheets={sheets ?? NONE}
              zoom={view.zoom}
              selectedIds={selectedIds}
              scale={boxScale}
            />
          ) : (
            <DeviceShapes devices={devicesOnSheet} zoom={view.zoom} selectedIds={selectedIds} />
          )}
          {schematic && (
            <CableKey
              sheet={sheet}
              connections={connections ?? NONE}
              blocks={blocks ?? NONE}
              cableTypes={cableTypes ?? NONE}
            />
          )}
          {pending && pending.sheetId === sheet.id && (
            <Shape
              points={[pending.a, pending.b]}
              closed={false}
              k={k}
              color={COLORS.calibrate}
              text="Calibrate"
              handles="small"
            />
          )}
          {preview}
        </Group>
      </Layer>
    </Stage>
  );
}

function useOnSheet<T extends { sheetId: string }>(all: readonly T[] | undefined, sheetId: string) {
  return useMemo(() => (all ?? []).filter((x) => x.sheetId === sheetId), [all, sheetId]);
}

const MeasurementShapes = memo(function MeasurementShapes({
  measurements,
  sheet,
  denominator,
  zoom,
  selectedIds,
}: {
  measurements: readonly Measurement[];
  sheet: Sheet;
  denominator: number;
  zoom: number;
  selectedIds: readonly string[];
}) {
  return (
    <>
      {measurements.map((m) => {
        const selected = selectedIds.includes(m.id);
        return (
          <Shape
            key={m.id}
            points={m.points}
            closed={m.kind === 'area'}
            k={1 / zoom}
            color={selected ? COLORS.selected : COLORS.measure}
            text={measurementValue(m, sheet.scale, denominator).text}
            handles={selected ? 'large' : 'small'}
          />
        );
      })}
    </>
  );
});

function Shape({
  points,
  closed,
  k,
  color,
  text,
  dashed,
  handles,
}: {
  points: readonly Point[];
  closed: boolean;
  k: number;
  color: string;
  text: string | null;
  dashed?: boolean;
  handles: 'small' | 'large';
}) {
  if (points.length === 0) return null;
  const flat = points.flatMap((p) => [p.x, p.y]);
  const labelAt = closed && points.length >= 3 ? polygonCentroid(points) : polylineMidpoint(points);
  return (
    <>
      {points.length > 1 && (
        <Line
          points={flat}
          closed={closed}
          fill={closed ? `${color}1f` : undefined}
          stroke={color}
          strokeWidth={2}
          strokeScaleEnabled={false}
          lineJoin="round"
          dash={dashed ? [8 * k, 5 * k] : undefined}
        />
      )}
      {points.map((p, i) => (
        <Dot key={i} p={p} k={k} color={color} large={handles === 'large'} />
      ))}
      {text && (
        <Label
          x={labelAt.x}
          y={labelAt.y}
          scaleX={k}
          scaleY={k}
          // Area labels sit centered on the room (approximate text size; exact
          // measuring isn't worth a render pass). Line labels point down at the line.
          offsetX={closed ? (text.length * 7.6 + 8) / 2 : 0}
          offsetY={closed ? 11 : 0}
        >
          <Tag
            fill="white"
            stroke={color}
            strokeWidth={1}
            cornerRadius={3}
            pointerDirection={closed ? undefined : 'down'}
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
      )}
    </>
  );
}

function Dot({ p, k, color, large }: { p: Point; k: number; color: string; large: boolean }) {
  return (
    <Circle
      x={p.x}
      y={p.y}
      radius={(large ? 6 : 3.5) * k}
      stroke={color}
      strokeWidth={2}
      strokeScaleEnabled={false}
      fill="white"
    />
  );
}
