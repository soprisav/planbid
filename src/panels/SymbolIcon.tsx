import type { DeviceAttrs } from '../model/types';
import type { LoadedSymbol } from '../symbols/library';
import { TILE_INK } from '../symbols/library';
import { TILE } from '../symbols/tile';

/**
 * A symbol drawn as inline SVG (palette buttons, lists), matching how it looks
 * on the sheet, with its attribute letters in the corners (so quick picks that
 * share a symbol, like ceiling and in-wall speakers, can be told apart).
 */
export function SymbolIcon({
  symbol,
  size = 28,
  attrs = symbol.defaultAttrs,
}: {
  symbol: LoadedSymbol;
  size?: number;
  attrs?: DeviceAttrs;
}) {
  const [vx, vy, vw, vh] = symbol.viewBox;
  const side = Math.max(vw, vh);
  const tile = symbol.look.style === 'tile';
  const cx = vx + vw / 2;
  const cy = vy + vh / 2;
  // Tiles fill the box, with the icon scaled down about the center.
  const iconScale = tile ? TILE.icon : 1;
  const outline = side * TILE.outline * 1.4; // a little heavier, as the icon is drawn small
  // Letters sit over the tile's corners with a white halo, so the icon stays compact.
  const pad = outline + side * 0.08;
  const fs = side * 0.38;
  const letter = (text: string, x: number, y: number, anchor: 'start' | 'end') =>
    text ? (
      <text
        x={x}
        y={y}
        fontSize={fs}
        fontWeight={700}
        textAnchor={anchor}
        fontFamily="Helvetica, Arial, sans-serif"
        fill={TILE_INK}
        stroke="white"
        strokeWidth={fs * 0.18}
        paintOrder="stroke"
      >
        {text}
      </text>
    ) : null;
  const l = cx - side / 2;
  const r = cx + side / 2;
  const t = cy - side / 2;
  const b = cy + side / 2;
  const icon = (
    <g transform={`translate(${cx} ${cy}) scale(${iconScale}) translate(${-cx} ${-cy})`}>
      {symbol.shapes.map((sh, i) =>
        sh.kind === 'path' ? (
          <path
            key={i}
            d={sh.d}
            fill={sh.fill ? 'currentColor' : 'none'}
            stroke={sh.stroke ? 'currentColor' : 'none'}
            strokeWidth={sh.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : (
          <text
            key={i}
            x={sh.x}
            y={sh.y}
            fontSize={sh.fontSize}
            fontWeight={sh.bold ? 700 : 400}
            textAnchor="middle"
            fontFamily="Helvetica, Arial, sans-serif"
            fill="currentColor"
          >
            {sh.text}
          </text>
        ),
      )}
    </g>
  );
  return (
    <svg
      width={size}
      height={size}
      viewBox={`${cx - side / 2 - pad} ${cy - side / 2 - pad} ${side + pad * 2} ${side + pad * 2}`}
      aria-hidden="true"
      style={{ color: symbol.look.ink, flex: 'none' }}
    >
      {tile && (
        <rect
          x={cx - side / 2}
          y={cy - side / 2}
          width={side}
          height={side}
          rx={side * TILE.corner}
          fill={symbol.look.fill ?? 'none'}
          stroke={TILE_INK}
          strokeWidth={outline}
        />
      )}
      {icon}
      {letter(attrs.mount, l - pad * 0.4, t + fs * 0.62, 'start')}
      {letter(attrs.tech, r + pad * 0.4, t + fs * 0.62, 'end')}
      {letter(attrs.ref, l - pad * 0.4, b + pad * 0.6, 'start')}
      {letter(attrs.tech2, r + pad * 0.4, b + pad * 0.6, 'end')}
    </svg>
  );
}
