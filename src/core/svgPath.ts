/**
 * SVG path data → a short list of absolute moves, lines and cubic curves.
 * PDFs only know those (plus close), so everything else is converted:
 * relative commands, H/V, smooth curves, quadratics and elliptical arcs.
 * Pure math, no DOM.
 */

import type { Point } from './geometry';

export type PathSeg =
  | { op: 'M'; to: Point }
  | { op: 'L'; to: Point }
  | { op: 'C'; c1: Point; c2: Point; to: Point }
  | { op: 'Z' };

export class SvgPathError extends Error {}

const NUMBER = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/y;
const SEPARATORS = /[\s,]*/y;

export function parseSvgPath(d: string): PathSeg[] {
  let pos = 0;
  const skip = () => {
    SEPARATORS.lastIndex = pos;
    SEPARATORS.exec(d);
    pos = SEPARATORS.lastIndex;
  };
  const atNumber = () => {
    skip();
    return pos < d.length && /[-+.\d]/.test(d[pos]);
  };
  const number = (): number => {
    skip();
    NUMBER.lastIndex = pos;
    const m = NUMBER.exec(d);
    if (!m) throw new SvgPathError(`Path command ${cmd} is missing numbers`);
    pos = NUMBER.lastIndex;
    return parseFloat(m[0]);
  };
  const nums = (n: number) => Array.from({ length: n }, number);
  // Arc flags are single digits and may be written without separators ("a5 5 0 01 10 0").
  const flag = (): boolean => {
    skip();
    const c = d[pos++];
    if (c !== '0' && c !== '1') throw new SvgPathError('Bad arc flag');
    return c === '1';
  };

  const segs: PathSeg[] = [];
  let cmd = '';
  let cur: Point = { x: 0, y: 0 };
  let start: Point = { x: 0, y: 0 };
  // Last control points, for the smooth S and T commands.
  let lastCubic: Point | null = null;
  let lastQuad: Point | null = null;

  for (skip(); pos < d.length; skip()) {
    if (/[MmLlHhVvCcSsQqTtAaZz]/.test(d[pos])) {
      cmd = d[pos++];
    } else if (!cmd || !atNumber()) {
      throw new SvgPathError(`Unexpected "${d[pos]}" in path data`);
    } else if (cmd === 'Z' || cmd === 'z') {
      throw new SvgPathError('Numbers after Z');
    }
    const upper = cmd.toUpperCase();
    const rel = cmd !== upper;
    const ox = rel ? cur.x : 0;
    const oy = rel ? cur.y : 0;

    let cubic: Point | null = null;
    let quad: Point | null = null;
    switch (upper) {
      case 'M': {
        const [x, y] = nums(2);
        cur = { x: ox + x, y: oy + y };
        start = cur;
        segs.push({ op: 'M', to: cur });
        // Extra pairs after a move are lines.
        cmd = rel ? 'l' : 'L';
        break;
      }
      case 'L': {
        const [x, y] = nums(2);
        cur = { x: ox + x, y: oy + y };
        segs.push({ op: 'L', to: cur });
        break;
      }
      case 'H': {
        const [x] = nums(1);
        cur = { x: ox + x, y: cur.y };
        segs.push({ op: 'L', to: cur });
        break;
      }
      case 'V': {
        const [y] = nums(1);
        cur = { x: cur.x, y: oy + y };
        segs.push({ op: 'L', to: cur });
        break;
      }
      case 'C': {
        const [x1, y1, x2, y2, x, y] = nums(6);
        const c2 = { x: ox + x2, y: oy + y2 };
        segs.push({ op: 'C', c1: { x: ox + x1, y: oy + y1 }, c2, to: { x: ox + x, y: oy + y } });
        cur = { x: ox + x, y: oy + y };
        cubic = c2;
        break;
      }
      case 'S': {
        const [x2, y2, x, y] = nums(4);
        const c1 = lastCubic ? { x: 2 * cur.x - lastCubic.x, y: 2 * cur.y - lastCubic.y } : cur;
        const c2 = { x: ox + x2, y: oy + y2 };
        segs.push({ op: 'C', c1, c2, to: { x: ox + x, y: oy + y } });
        cur = { x: ox + x, y: oy + y };
        cubic = c2;
        break;
      }
      case 'Q':
      case 'T': {
        let q: Point;
        let to: Point;
        if (upper === 'Q') {
          const [x1, y1, x, y] = nums(4);
          q = { x: ox + x1, y: oy + y1 };
          to = { x: ox + x, y: oy + y };
        } else {
          const [x, y] = nums(2);
          q = lastQuad ? { x: 2 * cur.x - lastQuad.x, y: 2 * cur.y - lastQuad.y } : cur;
          to = { x: ox + x, y: oy + y };
        }
        // A quadratic is a cubic with control points 2/3 of the way to q.
        segs.push({
          op: 'C',
          c1: { x: cur.x + (2 / 3) * (q.x - cur.x), y: cur.y + (2 / 3) * (q.y - cur.y) },
          c2: { x: to.x + (2 / 3) * (q.x - to.x), y: to.y + (2 / 3) * (q.y - to.y) },
          to,
        });
        cur = to;
        quad = q;
        break;
      }
      case 'A': {
        const [rx, ry, rot] = nums(3);
        const large = flag();
        const sweep = flag();
        const [x, y] = nums(2);
        const to = { x: ox + x, y: oy + y };
        segs.push(...arcToCubics(cur, to, rx, ry, rot, large, sweep));
        cur = to;
        break;
      }
      case 'Z':
        segs.push({ op: 'Z' });
        cur = start;
        break;
    }
    lastCubic = cubic;
    lastQuad = quad;
  }
  return segs;
}

/**
 * An SVG elliptical arc as cubic curves (at most 90° each), following the
 * endpoint-to-center conversion in the SVG spec (appendix B.2.4).
 */
export function arcToCubics(
  from: Point,
  to: Point,
  rx: number,
  ry: number,
  rotationDeg: number,
  largeArc: boolean,
  sweep: boolean,
): PathSeg[] {
  if (from.x === to.x && from.y === to.y) return [];
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (rx === 0 || ry === 0) return [{ op: 'L', to }];

  const phi = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (from.x - to.x) / 2;
  const dy = (from.y - to.y) / 2;
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;

  // Radii too small to reach: scale them up just enough.
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }

  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let coef = Math.sqrt(Math.max(0, num / den));
  if (largeArc === sweep) coef = -coef;
  const cxp = (coef * (rx * y1p)) / ry;
  const cyp = (coef * -(ry * x1p)) / rx;
  const cx = cos * cxp - sin * cyp + (from.x + to.x) / 2;
  const cy = sin * cxp + cos * cyp + (from.y + to.y) / 2;

  const angle = (ux: number, uy: number, vx: number, vy: number) =>
    Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const theta1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dTheta = angle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && dTheta > 0) dTheta -= 2 * Math.PI;
  if (sweep && dTheta < 0) dTheta += 2 * Math.PI;

  const n = Math.max(1, Math.ceil(Math.abs(dTheta) / (Math.PI / 2) - 1e-9));
  const step = dTheta / n;
  // Control-point distance for a circular arc of `step` radians.
  const k = (4 / 3) * Math.tan(step / 4);
  const pt = (t: number): Point => ({
    x: cx + cos * rx * Math.cos(t) - sin * ry * Math.sin(t),
    y: cy + sin * rx * Math.cos(t) + cos * ry * Math.sin(t),
  });
  const deriv = (t: number): Point => ({
    x: -cos * rx * Math.sin(t) - sin * ry * Math.cos(t),
    y: -sin * rx * Math.sin(t) + cos * ry * Math.cos(t),
  });

  const out: PathSeg[] = [];
  let t = theta1;
  let p = from;
  for (let j = 0; j < n; j++) {
    const t2 = t + step;
    const end = j === n - 1 ? to : pt(t2);
    const d1 = deriv(t);
    const d2 = deriv(t2);
    out.push({
      op: 'C',
      c1: { x: p.x + k * d1.x, y: p.y + k * d1.y },
      c2: { x: end.x - k * d2.x, y: end.y - k * d2.y },
      to: end,
    });
    p = end;
    t = t2;
  }
  return out;
}

/** 2D affine transform [a, b, c, d, e, f]: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Matrix = [number, number, number, number, number, number];

export function applyMatrix(m: Matrix, p: Point): Point {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] };
}

/** First `m`, then `n`. */
export function multiplyMatrix(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[1] * n[2],
    m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2],
    m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4],
    m[4] * n[1] + m[5] * n[3] + n[5],
  ];
}

export function invertMatrix(m: Matrix): Matrix {
  const det = m[0] * m[3] - m[1] * m[2];
  if (Math.abs(det) < 1e-12) throw new Error('Transform cannot be inverted');
  return [
    m[3] / det,
    -m[1] / det,
    -m[2] / det,
    m[0] / det,
    (m[2] * m[5] - m[3] * m[4]) / det,
    (m[1] * m[4] - m[0] * m[5]) / det,
  ];
}

/** Every point of the path moved by `m` (exact for lines and cubic curves). */
export function transformPath(segs: readonly PathSeg[], m: Matrix): PathSeg[] {
  const t = (p: Point) => applyMatrix(m, p);
  return segs.map((s) => {
    switch (s.op) {
      case 'M':
      case 'L':
        return { op: s.op, to: t(s.to) };
      case 'C':
        return { op: 'C', c1: t(s.c1), c2: t(s.c2), to: t(s.to) };
      case 'Z':
        return s;
    }
  });
}
