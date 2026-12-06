/**
 * Marked-up PDF export: copies the chosen sheets from the original PDFs and
 * draws PlanBid's markups on top as real vectors (sharp at any zoom, small
 * files), then adds the legend and/or takeoff summary page(s).
 *
 * Drawing happens in sheet space. Each page gets a transform (the inverse of
 * PDF.js's viewport transform) that maps sheet space back to the page's own
 * coordinates, so /Rotate and odd page boxes are handled exactly as on screen.
 * The original page content is wrapped in save/restore by pdf-lib, so nothing
 * it leaves behind (a stray transform, a clip) can shift our drawing.
 *
 * Loaded on demand (dynamic import), so pdf-lib only downloads when someone exports.
 */

import {
  appendBezierCurve,
  beginText,
  closePath,
  concatTransformationMatrix,
  endText,
  fill,
  fillAndStroke,
  LineCapStyle,
  LineJoinStyle,
  lineTo,
  moveText,
  moveTo,
  PDFDocument,
  PDFName,
  PDFPage,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  setDashPattern,
  setFillingRgbColor,
  setFontAndSize,
  setGraphicsState,
  setLineCap,
  setLineJoin,
  setLineWidth,
  setStrokingRgbColor,
  showText,
  StandardFonts,
  stroke,
  type PDFFont,
  type PDFOperator,
} from 'pdf-lib';
import { invertMatrix, type Matrix } from '../core/svgPath';
import type { SymbolLookup } from '../model/report';
import { isSchematic } from '../model/schematic';
import type { Project, Sheet } from '../model/types';
import {
  backingRect,
  cornerNoteOps,
  sheetOps,
  type DrawOp,
  type MeasureText,
  type SymbolSource,
} from './drawList';
import { endPagesNote, hasLegendContent, legendPages } from './legendPage';
import { cableSchedulePages, hasScheduleContent } from './schedulePage';

export interface ExportOptions {
  project: Project;
  /** Sheets to export, in the order they should appear. */
  sheetIds: readonly string[];
  /** Add the symbol legend at the end. */
  legend: boolean;
  /** Add the takeoff summary (device counts, cable footage) at the end. */
  summary: boolean;
  /** Add the cable schedule (every connection and run, one per row) at the end. */
  schedule: boolean;
  /** Original PDF bytes for a document. */
  pdfBytes: (documentId: string) => Uint8Array | undefined;
  /** PDF.js viewport transform at scale 1 for a sheet (PDF user space → sheet space). */
  viewportTransform: (sheet: Sheet) => Promise<Matrix>;
  symbols: SymbolSource;
  lookup: SymbolLookup;
  dateText: string;
  /** Called as pages are done, for a progress message. */
  onProgress?: (done: number, total: number) => void;
}

export async function exportMarkedUpPdf(o: ExportOptions): Promise<Uint8Array> {
  const { project } = o;
  const sheets = o.sheetIds
    .map((id) => project.sheets.find((s) => s.id === id))
    .filter((s): s is Sheet => !!s);
  if (sheets.length === 0) throw new Error('No sheets to export');

  const out = await PDFDocument.create();
  out.setTitle(project.name);
  out.setCreator('PlanBid (planbid.io)');
  out.setProducer('PlanBid (planbid.io)');
  const fonts = {
    regular: await out.embedFont(StandardFonts.Helvetica),
    bold: await out.embedFont(StandardFonts.HelveticaBold),
  };
  const painter = new Painter(fonts);

  // Copy pages one document at a time (one copy per document keeps shared
  // fonts and images from being duplicated), then add them in sheet order.
  const copied = new Map<string, PDFPage>();
  const planSheets = sheets.filter((s) => !isSchematic(s));
  for (const docId of new Set(planSheets.map((s) => s.documentId))) {
    const bytes = o.pdfBytes(docId);
    if (!bytes) throw new Error('The original PDF isn’t loaded. Reopen the project and try again.');
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const mine = planSheets.filter((s) => s.documentId === docId);
    const pages = await out.copyPages(
      src,
      mine.map((s) => s.pageIndex),
    );
    mine.forEach((s, i) => copied.set(s.id, pages[i]));
  }

  const legend = (o.legend || o.summary) && hasLegendContent(project, o.sheetIds);
  const schedule = o.schedule && hasScheduleContent(project, o.sheetIds);
  const note = endPagesNote({ legend: legend && o.legend, summary: legend && o.summary, schedule });
  const total = sheets.length + (legend ? 1 : 0) + (schedule ? 1 : 0);
  for (const [i, sheet] of sheets.entries()) {
    // Schematic pages have no PDF behind them: a blank page of their size.
    const schematic = isSchematic(sheet);
    const page = schematic
      ? out.addPage([sheet.width, sheet.height])
      : out.addPage(copied.get(sheet.id)!);
    const ops = sheetOps(project, sheet, o.symbols, painter.measure);
    const ownsLegendItems =
      project.devices.some((d) => d.sheetId === sheet.id) ||
      project.cableRuns.some((r) => r.sheetId === sheet.id) ||
      project.schematicBlocks.some((b) => b.sheetId === sheet.id);
    if ((legend || schedule) && ownsLegendItems)
      ops.push(...cornerNoteOps(sheet, note, painter.measure));
    if (ops.length) {
      // Sheet space is y-down from the top; a blank page's own space is y-up from the bottom.
      const toPage = schematic
        ? ([1, 0, 0, -1, 0, sheet.height] as Matrix)
        : invertMatrix(await o.viewportTransform(sheet));
      painter.paint(page, ops, toPage);
    }
    o.onProgress?.(i + 1, total);
    // Let the browser breathe (and paint the progress message) between pages.
    await new Promise((r) => setTimeout(r, 0));
  }

  if (legend) {
    const pages = legendPages({
      project,
      sheetIds: o.sheetIds,
      lookup: o.lookup,
      symbols: o.symbols,
      measure: painter.measure,
      dateText: o.dateText,
      legend: o.legend,
      summary: o.summary,
    });
    for (const lp of pages) {
      const page = out.addPage([lp.width, lp.height]);
      // Page space is y-up from the bottom; our layout is y-down from the top.
      painter.paint(page, lp.ops, [1, 0, 0, -1, 0, lp.height]);
    }
  }
  if (schedule) {
    const pages = cableSchedulePages({
      project,
      sheetIds: o.sheetIds,
      lookup: o.lookup,
      measure: painter.measure,
      dateText: o.dateText,
    });
    for (const sp of pages) {
      const page = out.addPage([sp.width, sp.height]);
      painter.paint(page, sp.ops, [1, 0, 0, -1, 0, sp.height]);
    }
  }
  o.onProgress?.(total, total);

  return out.save({ useObjectStreams: true });
}

/** Turns DrawOps into PDF drawing operators on a page. */
class Painter {
  private fonts: { regular: PDFFont; bold: PDFFont };
  private charsets: { regular: Set<number>; bold: Set<number> };

  constructor(fonts: { regular: PDFFont; bold: PDFFont }) {
    this.fonts = fonts;
    this.charsets = {
      regular: new Set(fonts.regular.getCharacterSet()),
      bold: new Set(fonts.bold.getCharacterSet()),
    };
  }

  /** The built-in PDF fonts only cover Western European text; anything else becomes "?". */
  private clean(text: string, bold: boolean): string {
    const set = bold ? this.charsets.bold : this.charsets.regular;
    let out = '';
    for (const ch of text.replace(/\t/g, '    ')) {
      out += set.has(ch.codePointAt(0)!) ? ch : '?';
    }
    return out;
  }

  measure: MeasureText = (text, size, bold) =>
    (bold ? this.fonts.bold : this.fonts.regular).widthOfTextAtSize(this.clean(text, bold), size);

  paint(page: PDFPage, ops: readonly DrawOp[], toPage: Matrix): void {
    const fontKeys = new Map<PDFFont, PDFName>();
    const gsKeys = new Map<string, PDFName>();
    const fontKey = (f: PDFFont) => {
      let k = fontKeys.get(f);
      if (!k) {
        k = page.node.newFontDictionary(f.name, f.ref);
        fontKeys.set(f, k);
      }
      return k;
    };
    const gsKey = (opacity: number, multiply: boolean) => {
      const id = `${opacity}:${multiply}`;
      let k = gsKeys.get(id);
      if (!k) {
        const dict = page.doc.context.obj({
          Type: 'ExtGState',
          ca: opacity,
          CA: opacity,
          ...(multiply ? { BM: 'Multiply' } : {}),
        });
        k = page.node.newExtGState('GS', dict);
        gsKeys.set(id, k);
      }
      return k;
    };

    const o: PDFOperator[] = [pushGraphicsState(), concatTransformationMatrix(...toPage)];
    for (const op of ops) {
      o.push(pushGraphicsState());
      const opacity = op.opacity ?? 1;
      const multiply = op.kind === 'path' && !!op.multiply;
      if (opacity < 1 || multiply) o.push(setGraphicsState(gsKey(opacity, multiply)));

      if (op.kind === 'path') {
        for (const s of op.segs) {
          if (s.op === 'M') o.push(moveTo(s.to.x, s.to.y));
          else if (s.op === 'L') o.push(lineTo(s.to.x, s.to.y));
          else if (s.op === 'C')
            o.push(appendBezierCurve(s.c1.x, s.c1.y, s.c2.x, s.c2.y, s.to.x, s.to.y));
          else o.push(closePath());
        }
        if (op.fill) o.push(setFillingRgbColor(...rgb(op.fill)));
        if (op.stroke) {
          const st = op.stroke;
          o.push(
            setStrokingRgbColor(...rgb(st.color)),
            setLineWidth(st.width),
            setLineCap(st.round ? LineCapStyle.Round : LineCapStyle.Butt),
            setLineJoin(st.round ? LineJoinStyle.Round : LineJoinStyle.Miter),
          );
          if (st.dash?.length) o.push(setDashPattern(st.dash, 0));
        }
        o.push(op.fill && op.stroke ? fillAndStroke() : op.fill ? fill() : stroke());
      } else {
        const font = op.bold ? this.fonts.bold : this.fonts.regular;
        const text = this.clean(op.text, op.bold);
        const w = font.widthOfTextAtSize(text, op.size);
        const dx = op.align === 'center' ? -w / 2 : op.align === 'right' ? -w : 0;
        const rad = ((op.rotation ?? 0) * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        o.push(
          // Move to the anchor, turn with the symbol, then flip y back up so glyphs stand upright.
          concatTransformationMatrix(cos, sin, -sin, cos, op.at.x, op.at.y),
          concatTransformationMatrix(1, 0, 0, -1, 0, 0),
        );
        if (op.backing) {
          // The box is in sheet space (y down); here y points up, so flip it.
          const r = backingRect(w, op.size, op.align);
          o.push(
            setFillingRgbColor(...rgb(op.backing)),
            rectangle(r.x, -(r.y + r.h), r.w, r.h),
            fill(),
          );
        }
        if (!op.backingOnly)
          o.push(
            setFillingRgbColor(...rgb(op.color)),
            beginText(),
            setFontAndSize(fontKey(font), op.size),
            moveText(dx, 0),
            showText(font.encodeText(text)),
            endText(),
          );
      }
      o.push(popGraphicsState());
    }
    o.push(popGraphicsState());
    page.pushOperators(...o);
  }
}

/** "#rrggbb" or "#rgb" → [r, g, b] in 0–1. Anything else is drawn dark gray. */
export function rgb(hex: string): [number, number, number] {
  let h = hex.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(h)) h = [...h].map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}/i.test(h)) return [0.29, 0.31, 0.34];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
}
