/**
 * Runs sheet recognition in the background after a plan set opens: reads each
 * page's text, finds the title block, and stores the number/title/tags. Uses the
 * low-priority render queue so it never slows down the sheet you're looking at.
 */

import { Util } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { create } from 'zustand';
import { analyzeSheetText, type TextItem } from '../core/sheetInfo';
import { getPage } from '../pdf/pdfjs';
import { enqueueBackground } from '../pdf/queue';
import { useProjectStore } from '../store/projectStore';

export const useRecognition = create<{ done: number; total: number }>(() => ({
  done: 0,
  total: 0,
}));

let runId = 0;

/** Read title blocks for every sheet not analyzed yet. Safe to call repeatedly. */
export function recognizeSheets(): void {
  const project = useProjectStore.getState().project;
  if (!project) return;
  const todo = project.sheets.filter((s) => !s.analyzed);
  const myRun = ++runId;
  useRecognition.setState({ done: 0, total: todo.length });
  const stillWanted = () =>
    myRun === runId && useProjectStore.getState().project?.id === project.id;

  for (const sheet of todo) {
    enqueueBackground(async () => {
      const page = await getPage(sheet.documentId, sheet.pageIndex);
      const vp = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const items: TextItem[] = [];
      for (const raw of content.items) {
        if (!('str' in raw) || !raw.str.trim()) continue;
        // Text position and size in the sheet as displayed (rotation applied, y down).
        const m = Util.transform(vp.transform, raw.transform);
        items.push({
          str: raw.str,
          x: m[4] / vp.width,
          y: m[5] / vp.height,
          size: Math.hypot(m[2], m[3]),
        });
      }
      return analyzeSheetText(items);
    }, stillWanted)
      .then((info) => {
        if (!info || !stillWanted()) return;
        useProjectStore.getState().applySheetInfo(sheet.id, info);
      })
      .catch((e) => console.warn(`Couldn't read sheet ${sheet.pageIndex + 1}`, e))
      .finally(() => {
        if (myRun === runId) useRecognition.setState((s) => ({ done: s.done + 1 }));
      });
  }
}
