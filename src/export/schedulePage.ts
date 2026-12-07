/**
 * The cable schedule at the end of an exported PDF: one row per cable, for
 * the installer. Schematic connections (label, cable, from device and port,
 * to device and port) and plan cable runs (label, cable, from, to, room,
 * footage) each get a full-width table on 11×17 landscape; long tables flow
 * onto more pages and repeat their column heads.
 *
 * Pure: produces DrawOps (see drawList.ts) in page space (points, y down).
 */

import { connectionsOnPage } from '../model/connection';
import type { Cell } from '../core/csv';
import { cableList, connectionList, type SymbolLookup, type Table } from '../model/report';
import type { Project } from '../model/types';
import { rectSegs, type MeasureText } from './drawList';
import {
  BRAND,
  fitText,
  INK,
  LEGEND_PAGE,
  MARGIN,
  MUTED,
  RULE,
  rule,
  text,
  wrapText,
  type LegendPage,
} from './legendPage';

export interface ScheduleInput {
  project: Project;
  sheetIds: readonly string[];
  lookup: SymbolLookup;
  measure: MeasureText;
  dateText: string;
}

/** A column: which table column it shows, its share of the width, and alignment. */
interface Col {
  name: string;
  head?: string;
  weight: number;
  right?: boolean;
  /** Wraps onto up to three lines instead of being cut short. */
  wrap?: boolean;
}

const CONNECTION_COLS: Col[] = [
  { name: 'Label', weight: 6 },
  { name: 'Cable', weight: 10 },
  { name: 'From', weight: 6 },
  { name: 'From device', head: 'Device', weight: 14 },
  { name: 'From port', head: 'Port', weight: 8 },
  { name: 'To', weight: 6 },
  { name: 'To device', head: 'Device', weight: 14 },
  { name: 'To port', head: 'Port', weight: 8 },
  { name: 'Page', weight: 10 },
  { name: 'Notes', weight: 18, wrap: true },
];

const RUN_COLS: Col[] = [
  { name: 'Label', weight: 6 },
  { name: 'Cable', weight: 12 },
  { name: 'From', weight: 7 },
  { name: 'To', weight: 7 },
  { name: 'Room', weight: 12 },
  { name: 'Sheet', weight: 12 },
  { name: 'Qty', weight: 4, right: true },
  { name: 'Total ft', head: 'Length', weight: 6, right: true },
  { name: 'Notes', weight: 28, wrap: true },
];

const SIZE = 8;
const ROW = 13;
const LINE = 9.5;
const HEAD = 16;
const ZEBRA = '#f1f3f5';

/** Whether the exported sheets have any cable to schedule. */
export function hasScheduleContent(project: Project, sheetIds: readonly string[]): boolean {
  const ids = new Set(sheetIds);
  return (
    sheetIds.some((id) => connectionsOnPage(project, id).length > 0) ||
    project.cableRuns.some((r) => ids.has(r.sheetId))
  );
}

export function cableSchedulePages(input: ScheduleInput): LegendPage[] {
  const { project, measure } = input;
  const ids = new Set(input.sheetIds);
  const sections: { title: string; table: Table; cols: Col[]; note?: string }[] = [];
  const connections = [...new Set(input.sheetIds.flatMap((id) => connectionsOnPage(project, id)))];
  if (connections.length)
    sections.push({
      title: 'Schematic connections',
      table: connectionList(project, connections, input.lookup),
      cols: CONNECTION_COLS,
    });
  const runs = project.cableRuns.filter((r) => ids.has(r.sheetId));
  if (runs.length)
    sections.push({
      title: 'Cable runs on the plans',
      table: cableList(project, runs),
      cols: RUN_COLS,
      note: 'Length is per cable, with slack and allowance, rounded up to whole feet; × Qty for the run’s total.',
    });

  const width = LEGEND_PAGE.width - 2 * MARGIN;
  const bottom = LEGEND_PAGE.height - MARGIN - 14;
  const pages: LegendPage[] = [];
  let page!: LegendPage;
  let y = 0;
  const newPage = () => {
    page = {
      ...LEGEND_PAGE,
      ops: [
        {
          kind: 'path',
          segs: rectSegs({ x: 0, y: 0, w: LEGEND_PAGE.width, h: LEGEND_PAGE.height }),
          fill: '#ffffff',
        },
      ],
    };
    pages.push(page);
    y = header(page, input, pages.length === 1, width);
  };

  newPage();
  for (const sec of sections) {
    const index = sec.cols.map((c) => sec.table.columns.indexOf(c.name));
    const total = sec.cols.reduce((n, c) => n + c.weight, 0);
    const xs: number[] = [];
    let x = MARGIN;
    const widths = sec.cols.map((c) => (c.weight / total) * width);
    for (const w of widths) {
      xs.push(x);
      x += w;
    }
    const cellText = (c: Cell) =>
      typeof c === 'number' ? c.toLocaleString('en-US') : c == null || c === '' ? '–' : String(c);

    const heads = () => {
      page.ops.push(
        ...sec.cols.map((c, i) =>
          text(c.head ?? c.name, c.right ? xs[i] + widths[i] - 4 : xs[i] + 4, y + 10, 7, {
            bold: true,
            color: MUTED,
            align: c.right ? 'right' : 'left',
          }),
        ),
        rule(MARGIN, y + HEAD - 2, width, INK, 0.75),
      );
      y += HEAD;
    };
    const title = (continued: boolean) => {
      page.ops.push(
        text(`${sec.title}${continued ? ' (continued)' : ''}`, MARGIN, y + 14, 11, { bold: true }),
      );
      y += 22;
      heads();
    };

    // A title needs its heads and at least two rows under it.
    if (y + 22 + HEAD + 2 * ROW > bottom) newPage();
    title(false);
    sec.table.rows.forEach((row, r) => {
      const lines = sec.cols.map((c, i) => {
        const t = cellText(row[index[i]]);
        if (!c.wrap) return [fitText(t, widths[i] - 8, SIZE, i === 0, measure)];
        const wrapped = wrapText(t, widths[i] - 8, SIZE, false, measure);
        return wrapped.length > 3
          ? [
              ...wrapped.slice(0, 2),
              fitText(wrapped.slice(2).join(' '), widths[i] - 8, SIZE, false, measure),
            ]
          : wrapped;
      });
      const h = ROW + (Math.max(...lines.map((l) => l.length)) - 1) * LINE;
      if (y + h > bottom) {
        newPage();
        title(true);
      }
      if (r % 2 === 1)
        page.ops.push({
          kind: 'path',
          segs: rectSegs({ x: MARGIN, y, w: width, h }),
          fill: ZEBRA,
        });
      lines.forEach((ls, i) => {
        const c = sec.cols[i];
        ls.forEach((t, k) =>
          page.ops.push(
            text(t, c.right ? xs[i] + widths[i] - 4 : xs[i] + 4, y + 9.5 + k * LINE, SIZE, {
              bold: i === 0,
              color: t === '–' ? MUTED : INK,
              align: c.right ? 'right' : 'left',
            }),
          ),
        );
      });
      y += h;
    });
    page.ops.push(rule(MARGIN, y, width, RULE, 0.5));
    y += 6;
    if (sec.note) {
      page.ops.push(text(sec.note, MARGIN, y + 9, 7, { color: MUTED }));
      y += 12;
    }
    y += 18;
  }

  pages.forEach((p, i) =>
    p.ops.push(
      text(
        `Drawn in PlanBid (planbid.io) · cable schedule page ${i + 1} of ${pages.length}`,
        LEGEND_PAGE.width - MARGIN,
        LEGEND_PAGE.height - MARGIN,
        7,
        { color: MUTED, align: 'right' },
      ),
    ),
  );
  return pages;
}

/** The page header; returns where content starts. */
function header(page: LegendPage, input: ScheduleInput, first: boolean, w: number): number {
  const name = fitText(input.project.name, w * 0.7, first ? 18 : 11, true, input.measure);
  if (first) {
    page.ops.push(
      text(name, MARGIN, MARGIN + 16, 18, { bold: true }),
      text(`Cable schedule · ${input.dateText}`, MARGIN, MARGIN + 32, 9, { color: MUTED }),
      rule(MARGIN, MARGIN + 42, w, BRAND, 1.5),
    );
    return MARGIN + 54;
  }
  page.ops.push(
    text(`${name}: cable schedule (continued)`, MARGIN, MARGIN + 11, 11, { bold: true }),
    rule(MARGIN, MARGIN + 18, w, BRAND, 1),
  );
  return MARGIN + 28;
}
