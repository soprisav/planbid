/**
 * Label check: finds devices whose letters or tag sit on top of the plan's own
 * text (dimensions, room names, wall tags) or run into other devices. Reads each sheet's text with
 * PDF.js, measures every device label as drawn on screen, and compares the two
 * with the pure check in core/clearSpace.ts. Results are temporary (not saved).
 */

import { isSchematic } from '../model/schematic';
import { Util } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { create } from 'zustand';
import { findClashes, planTextQuad, type Clash, type PlanText } from '../core/clearSpace';
import { deviceBody, deviceLabelBoxes } from '../export/drawList';
import type { Id, Project, Sheet } from '../model/types';
import { getPage } from '../pdf/pdfjs';
import { useProjectStore } from '../store/projectStore';
import { getSymbol } from '../symbols/library';
import { labelWidth } from '../viewer/measureText';

export interface SheetCheck {
  sheetId: Id;
  /** Devices on the sheet that were checked. */
  checked: number;
  clashes: Clash[];
  /** The sheet has no readable text (a scan): only devices against each other were checked. */
  noText: boolean;
}

interface LabelCheckState {
  running: boolean;
  /** null until the first check. */
  results: SheetCheck[] | null;
  /** The project data the results were worked out from, to spot later edits. */
  checkedAgainst: Project | null;
  error: string | null;
}

export const useLabelCheck = create<LabelCheckState>(() => ({
  running: false,
  results: null,
  checkedAgainst: null,
  error: null,
}));

let runId = 0;

/** Check the given sheets (only those with devices are read). */
export async function runLabelCheck(sheets: readonly Sheet[]): Promise<void> {
  const project = useProjectStore.getState().project;
  if (!project) return;
  const myRun = ++runId;
  useLabelCheck.setState({ running: true, error: null });
  try {
    const results: SheetCheck[] = [];
    for (const sheet of sheets) {
      if (isSchematic(sheet)) continue; // no plan text; devices show there as boxes
      const devices = project.devices.filter((d) => d.sheetId === sheet.id);
      if (!devices.length) continue;
      const text = await sheetText(sheet);
      if (myRun !== runId) return;
      const labels = devices.flatMap((d) => deviceLabelBoxes(d, getSymbol(d.symbolId), labelWidth));
      const bodies = devices.flatMap((d) => deviceBody(d, getSymbol(d.symbolId)) ?? []);
      // Devices are checked against each other even on a scan; plan text only when there is some.
      results.push({
        sheetId: sheet.id,
        checked: devices.length,
        clashes: findClashes(labels, text, bodies),
        noText: text.length === 0,
      });
    }
    useLabelCheck.setState({ running: false, results, checkedAgainst: project });
  } catch (e) {
    console.warn('Label check failed', e);
    if (myRun === runId)
      useLabelCheck.setState({ running: false, error: "Couldn't read the sheet's text." });
  }
}

export function clearLabelCheck(): void {
  runId++;
  useLabelCheck.setState({ running: false, results: null, checkedAgainst: null, error: null });
}

/** Plan text per page; a page's text never changes, so keep the last few. */
const textCache = new Map<string, PlanText[]>();
const TEXT_CACHE_PAGES = 12;

async function sheetText(sheet: Sheet): Promise<PlanText[]> {
  const key = `${sheet.documentId}:${sheet.pageIndex}`;
  const hit = textCache.get(key);
  if (hit) return hit;
  const page = await getPage(sheet.documentId, sheet.pageIndex);
  const vp = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const out: PlanText[] = [];
  for (const raw of content.items) {
    if (!('str' in raw) || !raw.str.trim() || !(raw.width > 0)) continue;
    // Text position, direction and size in the sheet as displayed (rotation applied, y down).
    const m = Util.transform(vp.transform, raw.transform);
    out.push({ str: raw.str, quad: planTextQuad(m, raw.width) });
  }
  if (textCache.size >= TEXT_CACHE_PAGES) textCache.delete(textCache.keys().next().value!);
  textCache.set(key, out);
  return out;
}
