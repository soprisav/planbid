/**
 * Devices drawn on the sheet. Symbols are a fixed size on paper (like CAD
 * symbols), so they grow and shrink with the drawing as you zoom.
 */

import { memo } from 'react';
import { Circle, Group, Path, Rect, Text } from 'react-konva';
import type { Device } from '../model/types';
import { getSymbol, TILE_INK, type LoadedSymbol } from '../symbols/library';
import { backingRect, baselineOffset, type TextAlign } from '../export/drawList';
import { deviceTagText } from '../model/deviceLabel';
import { ATTR_SIZE, LABEL_BACKING, TAG_SIZE, TILE } from '../symbols/tile';
import { COLORS } from './colors';
import { ATTR_FONT, labelWidth, TAG_FONT } from './measureText';

// Keep in step with src/export/drawList.ts, which draws the same thing into PDFs.

/**
 * Memoized: panning changes only the view, so the device list isn't rebuilt
 * (with 1,000+ devices that rebuild was most of each frame).
 */
export const DeviceShapes = memo(function DeviceShapes({
  devices,
  zoom,
  selectedIds,
}: {
  devices: readonly Device[];
  zoom: number;
  selectedIds: readonly string[];
}) {
  // Hide text when it would be unreadably small on screen.
  const showTags = TAG_SIZE * zoom >= 7;
  const showAttrs = ATTR_SIZE * zoom >= 6;
  return (
    <>
      {devices.map((d) => {
        const sym = getSymbol(d.symbolId);
        if (!sym) return <MissingSymbol key={d.id} d={d} />;
        const selected = selectedIds.includes(d.id);
        return (
          <DeviceShape
            key={d.id}
            d={d}
            sym={sym}
            // Zoom only changes the selection outline, so other devices skip re-rendering.
            zoom={selected ? zoom : 1}
            selected={selected}
            showTag={showTags}
            showAttrs={showAttrs}
          />
        );
      })}
    </>
  );
});

const DeviceShape = memo(function DeviceShape({
  d,
  sym,
  zoom,
  selected,
  showTag,
  showAttrs,
}: {
  d: Device;
  sym: LoadedSymbol;
  zoom: number;
  selected: boolean;
  showTag: boolean;
  showAttrs: boolean;
}) {
  const [vx, vy, vw, vh] = sym.viewBox;
  const size = sym.paperSize;
  const tile = sym.look.style === 'tile';
  const s = (size * (tile ? TILE.icon : 1)) / Math.max(vw, vh);
  const color = sym.look.ink;
  const pad = size * 0.18;
  const ink = tile ? TILE_INK : color;
  const hasTag = showTag && !!d.tag;
  return (
    <Group x={d.position.x} y={d.position.y}>
      {/* Label boxes go under the symbol: they hide plan lines but never the tile. */}
      {showAttrs && <Attrs attrs={d.attrs} half={size / 2} color={ink} part="backing" />}
      {hasTag && <Tag d={d} half={size / 2} below={showAttrs} color={ink} part="backing" />}
      {selected &&
        (tile ? (
          <Rect
            x={-size / 2 - pad}
            y={-size / 2 - pad}
            width={size + pad * 2}
            height={size + pad * 2}
            cornerRadius={size * TILE.corner + pad}
            stroke={COLORS.selected}
            strokeWidth={2}
            strokeScaleEnabled={false}
            dash={[6 / zoom, 4 / zoom]}
          />
        ) : (
          <Circle
            radius={size * 0.72}
            stroke={COLORS.selected}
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
      {showAttrs && <Attrs attrs={d.attrs} half={size / 2} color={ink} part="text" />}
      {hasTag && <Tag d={d} half={size / 2} below={showAttrs} color={ink} part="text" />}
    </Group>
  );
});

/** A device whose symbol library isn't installed: show a placeholder, keep the data. */
function MissingSymbol({ d }: { d: Device }) {
  return (
    <Group x={d.position.x} y={d.position.y}>
      <Circle radius={8} stroke="#868e96" strokeWidth={1} dash={[2, 2]} />
      <Text x={-8} y={-3} width={16} align="center" text="?" fontSize={7} fill="#868e96" />
    </Group>
  );
}

/**
 * The four ANSI/J-STD-710 attribute positions around a symbol: mount top-left,
 * technology top-right, schedule reference bottom-left, secondary technology
 * bottom-right. They never rotate with the symbol, so they stay readable.
 */
function Attrs({
  attrs,
  half,
  color,
  part,
}: {
  attrs: Device['attrs'];
  half: number;
  color: string;
  /** The white boxes (drawn under the symbol) or the letters (on top). */
  part: 'backing' | 'text';
}) {
  const w = ATTR_SIZE * 4; // room for a few characters
  const gap = 0.8;
  const top = -half - ATTR_SIZE * 0.55;
  const bottom = half - ATTR_SIZE * 0.4;
  const label = (text: string, y: number, side: 'left' | 'right') => {
    if (!text) return null;
    // Left letters end at the symbol's left edge; right letters start at its right edge.
    const edge = side === 'left' ? -half - gap : half + gap;
    if (part === 'backing') {
      return (
        <LabelBacking
          text={text}
          size={ATTR_SIZE}
          bold={false}
          x={edge}
          y={y}
          align={side === 'left' ? 'right' : 'left'}
        />
      );
    }
    return (
      <Text
        text={text}
        x={side === 'left' ? edge - w : edge}
        y={y}
        width={w}
        align={side === 'left' ? 'right' : 'left'}
        fontSize={ATTR_SIZE}
        fontFamily={ATTR_FONT}
        fill={color}
      />
    );
  };
  return (
    <>
      {label(attrs.mount, top, 'left')}
      {label(attrs.tech, top, 'right')}
      {label(attrs.ref, bottom, 'left')}
      {label(attrs.tech2, bottom, 'right')}
    </>
  );
}

/** The device tag (SPK-01, or SPK-01 ×2) centered under the symbol. */
function Tag({
  d,
  half,
  below,
  color,
  part,
}: {
  d: Device;
  half: number;
  below: boolean;
  color: string;
  part: 'backing' | 'text';
}) {
  const text = deviceTagText(d);
  const y = half + (below && (d.attrs.ref || d.attrs.tech2) ? ATTR_SIZE * 0.9 : 1.5);
  const w = half * 8;
  if (part === 'backing') {
    return <LabelBacking text={text} size={TAG_SIZE} bold x={0} y={y} align="center" />;
  }
  return (
    <Text
      x={-w / 2}
      y={y}
      width={w}
      align="center"
      text={text}
      fontSize={TAG_SIZE}
      fontStyle="bold"
      fontFamily={TAG_FONT}
      fill={color}
    />
  );
}

/**
 * White box behind a label: the same box the PDF export draws (backingRect in
 * drawList.ts). `y` is the top of the Konva text box; the baseline sits
 * baselineOffset(1) × size lower.
 */
function LabelBacking({
  text,
  size,
  bold,
  x,
  y,
  align,
}: {
  text: string;
  size: number;
  bold: boolean;
  /** Where the text is anchored: its left edge, right edge or center, per `align`. */
  x: number;
  y: number;
  align: TextAlign;
}) {
  const r = backingRect(labelWidth(text, size, bold), size, align);
  return (
    <Rect
      x={x + r.x}
      y={y + size * baselineOffset(1) + r.y}
      width={r.w}
      height={r.h}
      fill={LABEL_BACKING}
      listening={false}
    />
  );
}
