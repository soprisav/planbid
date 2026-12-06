/**
 * The page(s) added at the end of an exported PDF: the ANSI/J-STD-710 symbol
 * legend (symbols, every letter used, cable types) and/or the takeoff summary
 * (device counts, cable footage) for the exported sheets. Each part is
 * optional: a legend without quantities is what goes to a client. Laid out in columns on 11×17
 * landscape; long content flows onto more pages.
 *
 * Pure: produces DrawOps (see drawList.ts) in page space (points, y down).
 */

import type { Cell } from '../core/csv';
import {
  cableSummary,
  deviceSummary,
  legend,
  type LegendCode,
  type SymbolLookup,
} from '../model/report';
import type { CableType, Project } from '../model/types';
import {
  polySegs,
  rectSegs,
  symbolOps,
  type DrawOp,
  type MeasureText,
  type SymbolSource,
} from './drawList';
import { devicesShownOn } from '../model/schematic';

/** 11×17 (tabloid) landscape. */
export const LEGEND_PAGE = { width: 1224, height: 792 };
export const MARGIN = 36;
const GUTTER = 28;
const COLUMNS = 3;

export const INK = '#212529';
export const MUTED = '#5c636a';
export const RULE = '#ced4da';
const WARN = '#c92a2a';
export const BRAND = '#bf5700';

export interface LegendPage {
  width: number;
  height: number;
  ops: DrawOp[];
}

interface Block {
  h: number;
  /** Keep on the same column as the block after it (headings). */
  keepWithNext?: boolean;
  draw: (x: number, y: number, w: number) => DrawOp[];
}

const POSITION_NAME: Record<LegendCode['position'], string> = {
  M: 'Mounting (top left)',
  T: 'Technology (top right)',
  T2: 'Secondary technology (bottom right)',
  X: 'Schedule reference (bottom left)',
};

export function text(
  t: string,
  x: number,
  y: number,
  size: number,
  o: { bold?: boolean; color?: string; align?: 'left' | 'center' | 'right' } = {},
): DrawOp {
  return {
    kind: 'text',
    text: t,
    at: { x, y },
    size,
    bold: o.bold ?? false,
    color: o.color ?? INK,
    align: o.align ?? 'left',
  };
}

export function rule(x: number, y: number, w: number, color = RULE, width = 0.5): DrawOp {
  return {
    kind: 'path',
    segs: polySegs(
      [
        { x, y },
        { x: x + w, y },
      ],
      false,
    ),
    stroke: { color, width },
  };
}

/** Greedy word wrap to `width`; words longer than a line are broken. */
export function wrapText(
  t: string,
  width: number,
  size: number,
  bold: boolean,
  measure: MeasureText,
): string[] {
  const fits = (s: string) => measure(s, size, bold) <= width;
  const lines: string[] = [];
  let line = '';
  for (const word of t.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (fits(next)) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = word;
    while (!fits(line) && line.length > 1) {
      let n = line.length - 1;
      while (n > 1 && !fits(line.slice(0, n))) n--;
      lines.push(line.slice(0, n));
      line = line.slice(n);
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

/** One line, cut short with "…" if it doesn't fit. */
export function fitText(
  t: string,
  width: number,
  size: number,
  bold: boolean,
  measure: MeasureText,
) {
  if (measure(t, size, bold) <= width) return t;
  let n = t.length;
  while (n > 1 && measure(`${t.slice(0, n)}…`, size, bold) > width) n--;
  return `${t.slice(0, n)}…`;
}

const num = (c: Cell) => (typeof c === 'number' ? c.toLocaleString('en-US') : (c ?? '–'));

export interface LegendInput {
  project: Project;
  sheetIds: readonly string[];
  lookup: SymbolLookup;
  symbols: SymbolSource;
  measure: MeasureText;
  /** Shown in the header, e.g. "Dec 1, 2026". */
  dateText: string;
  /** Symbols, letters and cable types. */
  legend: boolean;
  /** Device counts, labor and cable footage (and counts beside the symbols). */
  summary: boolean;
}

/** Whether the exported sheets have anything to put in a legend. */
export function hasLegendContent(project: Project, sheetIds: readonly string[]): boolean {
  const ids = new Set(sheetIds);
  return (
    devicesShownOn(project, ids).length > 0 || project.cableRuns.some((r) => ids.has(r.sheetId))
  );
}

export function legendPages(input: LegendInput): LegendPage[] {
  const { project, lookup, symbols, measure } = input;
  const ids = new Set(input.sheetIds);
  // Plan devices shown on an exported schematic page count too (once each).
  const devices = devicesShownOn(project, ids);
  const runs = project.cableRuns.filter((r) => ids.has(r.sheetId));
  const l = legend(devices, runs, project.cableTypes, lookup);
  const colW = (LEGEND_PAGE.width - 2 * MARGIN - (COLUMNS - 1) * GUTTER) / COLUMNS;

  const blocks: Block[] = [];
  const heading = (title: string) =>
    blocks.push({
      h: 26,
      keepWithNext: true,
      draw: (x, y, w) => [
        text(title, x, y + 15, 11, { bold: true }),
        rule(x, y + 20, w, INK, 0.75),
      ],
    });
  const subheading = (title: string) =>
    blocks.push({
      h: 16,
      keepWithNext: true,
      draw: (x, y) => [text(title, x, y + 11, 7.5, { bold: true, color: MUTED })],
    });

  // Symbols
  if (input.legend && l.symbols.length) {
    heading('Symbols');
    for (const s of l.symbols) {
      const sym = symbols(s.id);
      blocks.push({
        h: 26,
        draw: (x, y, w) => [
          ...(sym ? symbolOps(sym, { x: x + 11, y: y + 12 }, 0, 18) : []),
          text(fitText(s.name, w - 80, 9, true, measure), x + 32, y + 11, 9, { bold: true }),
          text(s.category, x + 32, y + 21, 7, { color: MUTED }),
          ...(input.summary
            ? [text(`${s.count.toLocaleString('en-US')}`, x + w, y + 15, 9, { align: 'right' })]
            : []),
        ],
      });
    }
  }

  // Letters, grouped by position
  if (input.legend && l.codes.length) {
    heading('Symbol letters');
    let position: LegendCode['position'] | null = null;
    for (const c of l.codes) {
      if (c.position !== position) {
        position = c.position;
        subheading(POSITION_NAME[c.position]);
      }
      const codeW = 42;
      const meaning = wrapText(
        c.meaning ?? 'Not a standard code (defined on the drawings)',
        colW - codeW,
        8.5,
        false,
        measure,
      );
      const used = wrapText(`On: ${c.usedOn.join(', ')}`, colW - codeW, 7, false, measure);
      blocks.push({
        h: meaning.length * 11 + used.length * 9 + 5,
        draw: (x, y) => [
          text(c.code, x, y + 10, 9, { bold: true }),
          ...meaning.map((t, i) =>
            text(t, x + codeW, y + 10 + i * 11, 8.5, { color: c.meaning ? INK : WARN }),
          ),
          ...used.map((t, i) =>
            text(t, x + codeW, y + 10 + meaning.length * 11 + i * 9, 7, { color: MUTED }),
          ),
        ],
      });
    }
  }

  // Cable types
  if (input.legend && l.cableTypes.length) {
    heading('Cables');
    for (const t of l.cableTypes) blocks.push({ h: 18, draw: (x, y, w) => cableRow(t, x, y, w) });
  }

  // Device counts
  if (input.summary && devices.length) {
    heading('Device counts');
    const t = deviceSummary(devices, lookup);
    const qtyX = colW - 64;
    blocks.push({
      h: 14,
      draw: (x, y, w) => [
        text('Device', x, y + 10, 7.5, { bold: true, color: MUTED }),
        text('Qty', x + qtyX, y + 10, 7.5, { bold: true, color: MUTED, align: 'right' }),
        text('Labor hrs', x + w, y + 10, 7.5, { bold: true, color: MUTED, align: 'right' }),
      ],
    });
    let category: Cell = null;
    for (const [cat, name, qty, labor] of t.rows) {
      if (cat !== category) {
        category = cat;
        if (cat) subheading(String(cat));
      }
      blocks.push({
        h: 13,
        draw: (x, y, w) => [
          text(fitText(String(name), qtyX - 40, 8.5, false, measure), x, y + 10, 8.5),
          text(num(qty), x + qtyX, y + 10, 8.5, { align: 'right' }),
          text(num(labor), x + w, y + 10, 8.5, { align: 'right' }),
        ],
      });
    }
    if (t.footer) {
      const [, , qty, labor] = t.footer;
      blocks.push({
        h: 17,
        draw: (x, y, w) => [
          rule(x, y + 3, w, INK, 0.5),
          text('Total', x, y + 14, 8.5, { bold: true }),
          text(num(qty), x + qtyX, y + 14, 8.5, { bold: true, align: 'right' }),
          text(num(labor), x + w, y + 14, 8.5, { bold: true, align: 'right' }),
        ],
      });
    }
  }

  // Cable footage
  if (input.summary && runs.length) {
    heading('Cable footage');
    const t = cableSummary(project, runs);
    const runsX = colW - 64;
    blocks.push({
      h: 14,
      draw: (x, y, w) => [
        text('Cable', x, y + 10, 7.5, { bold: true, color: MUTED }),
        text('Runs', x + runsX, y + 10, 7.5, { bold: true, color: MUTED, align: 'right' }),
        text('Total ft', x + w, y + 10, 7.5, { bold: true, color: MUTED, align: 'right' }),
      ],
    });
    for (const [name, nRuns, , ft, note] of t.rows) {
      const noteLines = note ? wrapText(String(note), colW, 7, false, measure) : [];
      blocks.push({
        h: 13 + noteLines.length * 9,
        draw: (x, y, w) => [
          text(fitText(String(name), runsX - 40, 8.5, false, measure), x, y + 10, 8.5),
          text(num(nRuns), x + runsX, y + 10, 8.5, { align: 'right' }),
          text(`${num(ft)}'`, x + w, y + 10, 8.5, { align: 'right' }),
          ...noteLines.map((n, i) => text(n, x, y + 19 + i * 9, 7, { color: WARN })),
        ],
      });
    }
    const foot = wrapText(
      'Footage includes each run’s slack and per-run allowance, rounded up to whole feet. ' +
        'Lengths depend on each sheet’s scale: check it against a known dimension.',
      colW,
      7,
      false,
      measure,
    );
    blocks.push({
      h: foot.length * 9 + 8,
      draw: (x, y) => foot.map((f, i) => text(f, x, y + 12 + i * 9, 7, { color: MUTED })),
    });
  }

  return flow(blocks, input, colW);
}

function cableRow(t: CableType, x: number, y: number, w: number): DrawOp[] {
  return [
    {
      kind: 'path',
      segs: polySegs(
        [
          { x: x + 1, y: y + 8 },
          { x: x + 23, y: y + 8 },
        ],
        false,
      ),
      stroke: { color: t.color, width: 1.8, dash: t.dash?.map((d) => d * 0.7), round: true },
    },
    text(t.name, x + 32, y + 11, 9),
    text(`Labels ${t.labelPrefix}-001…`, x + w, y + 11, 7.5, { color: MUTED, align: 'right' }),
  ];
}

/** Places blocks top to bottom in columns, starting new pages as needed. */
function flow(blocks: Block[], input: LegendInput, colW: number): LegendPage[] {
  const pages: LegendPage[] = [];
  const bottom = LEGEND_PAGE.height - MARGIN - 14; // room for the footer line
  let page: LegendPage;
  let col = 0;
  let top = 0;
  let y = 0;

  const newPage = () => {
    // An explicit white page: some PDF viewers and converters show an unpainted page as black.
    const paper: DrawOp = {
      kind: 'path',
      segs: rectSegs({ x: 0, y: 0, w: LEGEND_PAGE.width, h: LEGEND_PAGE.height }),
      fill: '#ffffff',
    };
    page = { ...LEGEND_PAGE, ops: [paper] };
    pages.push(page);
    top = header(page, input, pages.length === 1);
    col = 0;
    y = top;
  };
  const nextColumn = () => {
    col++;
    if (col >= COLUMNS) newPage();
    else y = top;
  };

  newPage();
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    // A heading pulls along its first row; don't leave it alone at a column bottom.
    let need = b.h;
    for (let j = i; blocks[j]?.keepWithNext && blocks[j + 1]; j++) need += blocks[j + 1].h;
    if (y + need > bottom && y > top) nextColumn();
    const x = MARGIN + col * (colW + GUTTER);
    page!.ops.push(...b.draw(x, y, colW));
    y += b.h;
  }

  pages.forEach((p, i) =>
    p.ops.push(
      text(
        `Drawn in PlanBid (planbid.io) · page ${i + 1} of ${pages.length}`,
        LEGEND_PAGE.width - MARGIN,
        LEGEND_PAGE.height - MARGIN,
        7,
        { color: MUTED, align: 'right' },
      ),
    ),
  );
  return pages;
}

/** Draws the page header and returns where content starts. */
function header(page: LegendPage, input: LegendInput, first: boolean): number {
  const w = LEGEND_PAGE.width - 2 * MARGIN;
  const name = fitText(input.project.name, w * 0.7, 18, true, input.measure);
  if (first) {
    const n = input.sheetIds.length;
    page.ops.push(
      text(name, MARGIN, MARGIN + 16, 18, { bold: true }),
      text(
        `${endPagesTitle(input)} · ${n} sheet${n === 1 ? '' : 's'} · ${input.dateText}`,
        MARGIN,
        MARGIN + 32,
        9,
        { color: MUTED },
      ),
      rule(MARGIN, MARGIN + 42, w, BRAND, 1.5),
    );
    return MARGIN + 54;
  }
  page.ops.push(
    text(`${name}: ${endPagesTitle(input).toLowerCase()} (continued)`, MARGIN, MARGIN + 11, 11, {
      bold: true,
    }),
    rule(MARGIN, MARGIN + 18, w, BRAND, 1),
  );
  return MARGIN + 28;
}

/** "Symbol legend", "Takeoff summary" or both, for headers. */
export function endPagesTitle(parts: { legend: boolean; summary: boolean }): string {
  if (parts.legend && parts.summary) return 'Symbol legend and takeoff summary';
  return parts.legend ? 'Symbol legend' : 'Takeoff summary';
}

/** The corner note on marked sheets: names whichever end pages there are. */
export function endPagesNote(parts: {
  legend: boolean;
  summary: boolean;
  schedule: boolean;
}): string {
  const names = [
    parts.legend || parts.summary ? endPagesTitle(parts) : '',
    parts.schedule ? (parts.legend || parts.summary ? 'cable schedule' : 'Cable schedule') : '',
  ].filter(Boolean);
  return `${names.join(' and ')}: see last pages`;
}
