/**
 * Devices drawn on the sheet. Symbols are a fixed size on paper (like CAD
 * symbols), so they grow and shrink with the drawing as you zoom.
 */

import { Circle, Group, Path, Rect, Text } from 'react-konva';
import type { Device } from '../model/types';
import { getSymbol, TILE_INK, type LoadedSymbol } from '../symbols/library';
import { TILE } from '../symbols/tile';

/** Tag text size on paper, in points. */
const TAG_SIZE = 5;

export function DeviceShapes({
  devices,
  zoom,
  selectedId,
}: {
  devices: readonly Device[];
  zoom: number;
  selectedId: string | null;
}) {
  const showTags = TAG_SIZE * zoom >= 7; // hide tags when they'd be unreadably small
  return (
    <>
      {devices.map((d) => {
        const sym = getSymbol(d.symbolId);
        if (!sym) return <MissingSymbol key={d.id} d={d} />;
        return (
          <DeviceShape
            key={d.id}
            d={d}
            sym={sym}
            zoom={zoom}
            selected={d.id === selectedId}
            showTag={showTags}
          />
        );
      })}
    </>
  );
}

function DeviceShape({
  d,
  sym,
  zoom,
  selected,
  showTag,
}: {
  d: Device;
  sym: LoadedSymbol;
  zoom: number;
  selected: boolean;
  showTag: boolean;
}) {
  const [vx, vy, vw, vh] = sym.viewBox;
  const size = sym.paperSize;
  const tile = sym.look.style === 'tile';
  const s = (size * (tile ? TILE.icon : 1)) / Math.max(vw, vh);
  const color = sym.look.ink;
  const pad = size * 0.18;
  return (
    <Group x={d.position.x} y={d.position.y}>
      {selected &&
        (tile ? (
          <Rect
            x={-size / 2 - pad}
            y={-size / 2 - pad}
            width={size + pad * 2}
            height={size + pad * 2}
            cornerRadius={size * TILE.corner + pad}
            stroke="#e8590c"
            strokeWidth={2}
            strokeScaleEnabled={false}
            dash={[6 / zoom, 4 / zoom]}
          />
        ) : (
          <Circle
            radius={size * 0.72}
            stroke="#e8590c"
            strokeWidth={2}
            strokeScaleEnabled={false}
            dash={[6 / zoom, 4 / zoom]}
          />
        ))}
      {tile ? (
        <Rect
          x={-size / 2}
          y={-size / 2}
          width={size}
          height={size}
          cornerRadius={size * TILE.corner}
          fill={sym.look.fill ?? undefined}
          stroke={TILE_INK}
          strokeWidth={size * TILE.outline}
        />
      ) : (
        // White backing so the symbol reads on top of busy linework.
        <Circle radius={size * 0.5} fill="white" opacity={0.85} />
      )}
      <Group
        rotation={d.rotation}
        scaleX={s}
        scaleY={s}
        offsetX={vx + vw / 2}
        offsetY={vy + vh / 2}
      >
        {sym.shapes.map((sh, i) =>
          sh.kind === 'path' ? (
            <Path
              key={i}
              data={sh.d}
              stroke={sh.stroke ? color : undefined}
              strokeWidth={sh.strokeWidth}
              fill={sh.fill ? color : undefined}
              lineCap="round"
              lineJoin="round"
            />
          ) : (
            <Text
              key={i}
              x={sh.x - vw / 2}
              y={sh.y - sh.fontSize * 0.78}
              width={vw}
              align="center"
              text={sh.text}
              fontSize={sh.fontSize}
              fontStyle={sh.bold ? 'bold' : 'normal'}
              fontFamily="Helvetica, Arial, sans-serif"
              fill={color}
            />
          ),
        )}
      </Group>
      {showTag && d.tag && (
        <Text
          x={-size * 2}
          y={size * 0.58}
          width={size * 4}
          align="center"
          text={d.quantity > 1 ? `${d.tag} ×${d.quantity}` : d.tag}
          fontSize={TAG_SIZE}
          fontStyle="bold"
          fontFamily="system-ui, sans-serif"
          fill={tile ? TILE_INK : color}
        />
      )}
    </Group>
  );
}

/** A device whose symbol library isn't installed: show a placeholder, keep the data. */
function MissingSymbol({ d }: { d: Device }) {
  return (
    <Group x={d.position.x} y={d.position.y}>
      <Circle radius={8} stroke="#868e96" strokeWidth={1} dash={[2, 2]} />
      <Text x={-8} y={-3} width={16} align="center" text="?" fontSize={7} fill="#868e96" />
    </Group>
  );
}
