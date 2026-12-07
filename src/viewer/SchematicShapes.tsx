/**
 * Schematic pages on screen: the paper, its border and title box, and the
 * device boxes ("blocks"). Drawn from the same DrawOps the PDF export uses
 * (export/drawList.ts), so the screen and the printed page match.
 */

import { memo, useMemo, type CSSProperties } from 'react';
import { Line, Path, Rect, Text } from 'react-konva';
import type { PathSeg } from '../core/svgPath';
import type { View } from '../core/viewport';
import {
  baselineOffset,
  blocksOps,
  cableKeyOps,
  connectionsOps,
  framesOps,
  schematicFrameOps,
  type DrawOp,
} from '../export/drawList';
import { pageConnections } from '../model/connection';
import { framesOnPage } from '../model/frames';
import { BLOCK, blockRect } from '../model/schematic';
import type {
  CableType,
  Connection,
  Device,
  SchematicBlock,
  SchematicFrame as RoomFrame,
  Sheet,
} from '../model/types';
import { getSymbol } from '../symbols/library';
import { COLORS } from './colors';
import { ATTR_FONT, labelWidth, TAG_FONT } from './measureText';

/** The blank paper under a schematic page (the PDF layer's place on plan sheets). */
export function PaperLayer({ sheet, view }: { sheet: Sheet; view: View }) {
  const style: CSSProperties = {
    width: sheet.width,
    height: sheet.height,
    transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
  };
  return (
    <div className="pdf-layer">
      <div className="pdf-canvas" style={style} />
    </div>
  );
}

/** The page border and title box. */
export const SchematicFrame = memo(function SchematicFrame({
  sheet,
  projectName,
}: {
  sheet: Sheet;
  projectName: string;
}) {
  const ops = useMemo(
    () => schematicFrameOps(sheet, projectName, labelWidth),
    [sheet, projectName],
  );
  return <DrawOps ops={ops} />;
});

/** The boxes on one page, with a dashed outline around the selected ones. */
export const BlockShapes = memo(function BlockShapes({
  blocks,
  allBlocks,
  devices,
  sheets,
  zoom,
  selectedIds,
  scale,
}: {
  blocks: readonly SchematicBlock[];
  /** The page's box size. */
  scale: number;
  /** Every block in the project, for the "Also on …" notes. */
  allBlocks: readonly SchematicBlock[];
  devices: readonly Device[];
  sheets: readonly Sheet[];
  zoom: number;
  selectedIds: readonly string[];
}) {
  const sheetId = blocks[0]?.sheetId;
  const ops = useMemo(
    () =>
      sheetId
        ? blocksOps({ devices, schematicBlocks: allBlocks, sheets }, sheetId, getSymbol, labelWidth)
        : [],
    [sheetId, devices, allBlocks, sheets],
  );
  const pad = 3;
  return (
    <>
      <DrawOps ops={ops} />
      {blocks
        .filter((b) => selectedIds.includes(b.id))
        .map((b) => {
          const r = blockRect(b, scale);
          return (
            <Rect
              key={b.id}
              x={r.x - pad}
              y={r.y - pad}
              width={r.w + pad * 2}
              height={r.h + pad * 2}
              cornerRadius={BLOCK.corner * scale + pad}
              stroke={COLORS.selected}
              strokeWidth={2}
              strokeScaleEnabled={false}
              dash={[6 / zoom, 4 / zoom]}
              listening={false}
            />
          );
        })}
    </>
  );
});

/** The cable key above the title box (on top of everything, as in the PDF). */
export const CableKey = memo(function CableKey({
  sheet,
  connections,
  blocks,
  cableTypes,
}: {
  sheet: Sheet;
  connections: readonly Connection[];
  /** Every box in the project (a line may come from another page). */
  blocks: readonly SchematicBlock[];
  cableTypes: readonly CableType[];
}) {
  const ops = useMemo(
    () => cableKeyOps(sheet, { connections, schematicBlocks: blocks, cableTypes }, labelWidth),
    [sheet, connections, blocks, cableTypes],
  );
  return <DrawOps ops={ops} />;
});

/** Room and rack frames on one page, with a dashed blue outline on the selected ones. */
export const FrameShapes = memo(function FrameShapes({
  sheetId,
  frames,
  blocks,
  devices,
  scale,
  zoom,
  selectedIds,
}: {
  sheetId: string;
  /** The frames on this page. */
  frames: readonly RoomFrame[];
  /** The boxes on this page. */
  blocks: readonly SchematicBlock[];
  devices: readonly Device[];
  scale: number;
  zoom: number;
  selectedIds: readonly string[];
}) {
  const project = useMemo(
    () => ({ schematicFrames: frames, schematicBlocks: blocks, devices }),
    [frames, blocks, devices],
  );
  const ops = useMemo(
    () => framesOps(project, sheetId, labelWidth, scale),
    [project, sheetId, scale],
  );
  const selected = frames.some((f) => selectedIds.includes(f.id))
    ? framesOnPage(project, sheetId, scale).filter(({ frame }) => selectedIds.includes(frame.id))
    : [];
  const pad = 3;
  return (
    <>
      <DrawOps ops={ops} />
      {selected.map(({ frame, rect: r }) => (
        <Rect
          key={frame.id}
          x={r.x - pad}
          y={r.y - pad}
          width={r.w + pad * 2}
          height={r.h + pad * 2}
          cornerRadius={4 * scale + pad}
          stroke={COLORS.selected}
          strokeWidth={2}
          strokeScaleEnabled={false}
          dash={[6 / zoom, 4 / zoom]}
          listening={false}
        />
      ))}
    </>
  );
});

/** The lines between boxes on one page, with a glow under the selected ones. */
export const ConnectionShapes = memo(function ConnectionShapes({
  sheetId,
  connections,
  blocks,
  devices,
  sheets,
  cableTypes,
  selectedIds,
  scale,
}: {
  sheetId: string;
  /** The page's box size. */
  scale: number;
  /** Every line and box in the project (a line may continue on another page). */
  connections: readonly Connection[];
  blocks: readonly SchematicBlock[];
  devices: readonly Device[];
  sheets: readonly Sheet[];
  cableTypes: readonly CableType[];
  selectedIds: readonly string[];
}) {
  const ops = useMemo(
    () =>
      connectionsOps(
        { connections, schematicBlocks: blocks, cableTypes, devices, sheets },
        sheetId,
        labelWidth,
        scale,
      ),
    [sheetId, connections, blocks, cableTypes, devices, sheets, scale],
  );
  const selected = connections.filter((c) => selectedIds.includes(c.id));
  const routes = useMemo(
    () =>
      selected.length
        ? pageConnections({ connections, schematicBlocks: blocks, sheets }, sheetId, scale).routes
        : null,
    [selected.length, connections, blocks, sheets, sheetId, scale],
  );
  return (
    <>
      {routes &&
        selected.map((c) => {
          const path = routes.get(c.id);
          return path ? (
            <Line
              key={c.id}
              points={path.flatMap((p) => [p.x, p.y])}
              stroke={COLORS.selected}
              strokeWidth={7}
              strokeScaleEnabled={false}
              opacity={0.35}
              lineCap="round"
              lineJoin="round"
              listening={false}
            />
          ) : null;
        })}
      <DrawOps ops={ops} />
    </>
  );
});

/** Konva shapes for a list of DrawOps (paths and single-line text). */
function DrawOps({ ops }: { ops: readonly DrawOp[] }) {
  return (
    <>
      {ops.map((op, i) => {
        if (op.kind === 'path') {
          return (
            <Path
              key={i}
              data={pathData(op.segs)}
              fill={op.fill}
              stroke={op.stroke?.color}
              strokeWidth={op.stroke?.width ?? 0}
              dash={op.stroke?.dash}
              lineCap={op.stroke?.round ? 'round' : 'butt'}
              lineJoin={op.stroke?.round ? 'round' : 'miter'}
              opacity={op.opacity ?? 1}
              listening={false}
            />
          );
        }
        // Konva places text by its top-left; a DrawOp by its baseline anchor.
        const width = 2000;
        const x =
          op.align === 'left' ? op.at.x : op.at.x - (op.align === 'center' ? width / 2 : width);
        return (
          <Text
            key={i}
            x={x}
            y={op.at.y - op.size * baselineOffset(1)}
            width={op.align === 'left' ? undefined : width}
            align={op.align}
            text={op.text}
            fontSize={op.size}
            lineHeight={1}
            fontStyle={op.bold ? 'bold' : 'normal'}
            fontFamily={op.bold ? TAG_FONT : ATTR_FONT}
            fill={op.color}
            opacity={op.opacity ?? 1}
            wrap="none"
            listening={false}
          />
        );
      })}
    </>
  );
}

function pathData(segs: readonly PathSeg[]): string {
  return segs
    .map((s) =>
      s.op === 'M' || s.op === 'L'
        ? `${s.op}${s.to.x} ${s.to.y}`
        : s.op === 'C'
          ? `C${s.c1.x} ${s.c1.y} ${s.c2.x} ${s.c2.y} ${s.to.x} ${s.to.y}`
          : 'Z',
    )
    .join(' ');
}
