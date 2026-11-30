/**
 * Turns a symbol SVG (the restricted subset described in libraries/README.md)
 * into simple drawing instructions: path data and text. Every shape becomes an
 * SVG path string, which Konva draws crisply at any zoom and pdf-lib can draw
 * into an exported PDF.
 *
 * Deliberately strict: anything outside the subset is rejected, so a
 * contributed symbol can't silently render differently in the app and in PDFs.
 */

export type SymbolShape =
  | { kind: 'path'; d: string; fill: boolean; stroke: boolean; strokeWidth: number }
  | { kind: 'text'; x: number; y: number; text: string; fontSize: number; bold: boolean };

export class SymbolSvgError extends Error {}

const ALLOWED = new Set([
  'svg',
  'path',
  'circle',
  'ellipse',
  'rect',
  'line',
  'polyline',
  'polygon',
  'text',
]);
const FORBIDDEN_ATTRS = ['transform', 'style', 'class', 'clip-path', 'mask', 'filter'];

type Attrs = Record<string, string>;

function parseAttrs(src: string): Attrs {
  const out: Attrs = {};
  for (const m of src.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) out[m[1]] = m[2];
  return out;
}

const num = (a: Attrs, k: string, d = 0) => {
  const v = a[k];
  if (v === undefined) return d;
  const n = parseFloat(v);
  if (!Number.isFinite(n)) throw new SymbolSvgError(`Bad number in ${k}="${v}"`);
  return n;
};

function ellipsePath(cx: number, cy: number, rx: number, ry: number): string {
  return `M${cx - rx} ${cy} A${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;
}

function rectPath(x: number, y: number, w: number, h: number, r: number): string {
  if (r <= 0) return `M${x} ${y} H${x + w} V${y + h} H${x} Z`;
  r = Math.min(r, w / 2, h / 2);
  return (
    `M${x + r} ${y} H${x + w - r} A${r} ${r} 0 0 1 ${x + w} ${y + r} ` +
    `V${y + h - r} A${r} ${r} 0 0 1 ${x + w - r} ${y + h} ` +
    `H${x + r} A${r} ${r} 0 0 1 ${x} ${y + h - r} ` +
    `V${y + r} A${r} ${r} 0 0 1 ${x + r} ${y} Z`
  );
}

function pointsPath(points: string, close: boolean): string {
  const nums = points
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (nums.length < 4 || nums.length % 2 || nums.some((n) => !Number.isFinite(n))) {
    throw new SymbolSvgError(`Bad points="${points}"`);
  }
  let d = `M${nums[0]} ${nums[1]}`;
  for (let i = 2; i < nums.length; i += 2) d += ` L${nums[i]} ${nums[i + 1]}`;
  return close ? d + ' Z' : d;
}

export interface ParsedSymbol {
  viewBox: [number, number, number, number];
  shapes: SymbolShape[];
}

export function parseSymbolSvg(svg: string): ParsedSymbol {
  const clean = svg.replace(/<!--[\s\S]*?-->/g, '').replace(/<\?xml[^>]*>/, '');
  for (const m of clean.matchAll(/<\/?([a-zA-Z][\w:-]*)/g)) {
    if (!ALLOWED.has(m[1])) throw new SymbolSvgError(`<${m[1]}> isn't allowed in symbols`);
  }
  const root = /<svg\b([^>]*)>/.exec(clean);
  if (!root) throw new SymbolSvgError('Not an SVG');
  const rootAttrs = parseAttrs(root[1]);
  const vb = (rootAttrs.viewBox ?? '0 0 24 24')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (vb.length !== 4 || vb.some((n) => !Number.isFinite(n)) || vb[2] <= 0 || vb[3] <= 0) {
    throw new SymbolSvgError('Bad viewBox');
  }

  const inherit = {
    fill: rootAttrs.fill ?? 'black',
    stroke: rootAttrs.stroke ?? 'none',
    strokeWidth: num(rootAttrs, 'stroke-width', 1),
  };

  const shapes: SymbolShape[] = [];
  const el =
    /<(path|circle|ellipse|rect|line|polyline|polygon|text)\b([^>]*?)(?:\/>|>([^<]*)<\/\1>)/g;
  for (const m of clean.matchAll(el)) {
    const [, tag, rawAttrs, inner] = m;
    const a = parseAttrs(rawAttrs);
    for (const bad of FORBIDDEN_ATTRS) {
      if (a[bad] !== undefined) throw new SymbolSvgError(`"${bad}" isn't allowed in symbols`);
    }
    if (tag === 'text') {
      const text = (inner ?? '').trim();
      if (!text) continue;
      shapes.push({
        kind: 'text',
        x: num(a, 'x'),
        y: num(a, 'y'),
        text,
        fontSize: num(a, 'font-size', 6),
        bold: a['font-weight'] === 'bold' || num(a, 'font-weight', 400) >= 600,
      });
      continue;
    }
    let d: string;
    switch (tag) {
      case 'path':
        d = a.d ?? '';
        if (!d.trim()) throw new SymbolSvgError('<path> without d');
        break;
      case 'circle':
        d = ellipsePath(num(a, 'cx'), num(a, 'cy'), num(a, 'r'), num(a, 'r'));
        break;
      case 'ellipse':
        d = ellipsePath(num(a, 'cx'), num(a, 'cy'), num(a, 'rx'), num(a, 'ry'));
        break;
      case 'rect':
        d = rectPath(
          num(a, 'x'),
          num(a, 'y'),
          num(a, 'width'),
          num(a, 'height'),
          num(a, 'rx', num(a, 'ry')),
        );
        break;
      case 'line':
        d = `M${num(a, 'x1')} ${num(a, 'y1')} L${num(a, 'x2')} ${num(a, 'y2')}`;
        break;
      case 'polyline':
      case 'polygon':
        d = pointsPath(a.points ?? '', tag === 'polygon');
        break;
      default:
        continue;
    }
    const fill = (a.fill ?? inherit.fill) !== 'none';
    const stroke = (a.stroke ?? inherit.stroke) !== 'none';
    shapes.push({
      kind: 'path',
      d,
      fill,
      stroke,
      strokeWidth: a['stroke-width'] !== undefined ? num(a, 'stroke-width') : inherit.strokeWidth,
    });
  }
  if (shapes.length === 0) throw new SymbolSvgError('Symbol has no shapes');
  return { viewBox: vb as [number, number, number, number], shapes };
}
