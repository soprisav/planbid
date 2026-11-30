import type { LoadedSymbol } from '../symbols/library';
import { tradeColor } from '../viewer/colors';

/** A symbol drawn as inline SVG (palette buttons, lists). */
export function SymbolIcon({ symbol, size = 28 }: { symbol: LoadedSymbol; size?: number }) {
  const color = tradeColor(symbol.trade);
  return (
    <svg
      width={size}
      height={size}
      viewBox={symbol.viewBox.join(' ')}
      aria-hidden="true"
      style={{ color, flex: 'none' }}
    >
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
    </svg>
  );
}
