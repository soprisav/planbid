import type { LoadedSymbol } from '../symbols/library';
import { TILE_INK } from '../symbols/library';
import { TILE } from '../symbols/tile';

/** A symbol drawn as inline SVG (palette buttons, lists), matching how it looks on the sheet. */
export function SymbolIcon({ symbol, size = 28 }: { symbol: LoadedSymbol; size?: number }) {
  const [vx, vy, vw, vh] = symbol.viewBox;
  const side = Math.max(vw, vh);
  const tile = symbol.look.style === 'tile';
  const cx = vx + vw / 2;
  const cy = vy + vh / 2;
  // Tiles fill the box, with the icon scaled down about the center.
  const iconScale = tile ? TILE.icon : 1;
  const outline = side * TILE.outline * 1.4; // a little heavier, as the icon is drawn small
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
      viewBox={`${cx - side / 2 - outline} ${cy - side / 2 - outline} ${side + outline * 2} ${side + outline * 2}`}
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
    </svg>
  );
}
