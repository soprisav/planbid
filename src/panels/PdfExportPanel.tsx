/**
 * The "PDF" tab of the Publish window: choose sheets and download the plan set
 * with PlanBid's markups drawn on as vectors, plus (each optional) a symbol
 * legend and a takeoff summary at the end. Legend only is the client copy.
 */

import { useState } from 'react';
import { downloadBlob, safeFileName } from '../app/download';
import { getDocumentBytes } from '../app/projects';
import type { Matrix } from '../core/svgPath';
import { sheetHasMarkup } from '../export/drawList';
import { hasLegendContent } from '../export/legendPage';
import { hasScheduleContent } from '../export/schedulePage';
import type { SymbolLookup } from '../model/report';
import type { Project, Sheet } from '../model/types';
import { getPage } from '../pdf/pdfjs';
import { useUiStore } from '../store/uiStore';
import { getSymbol } from '../symbols/library';

type Which = 'marked' | 'current' | 'shown' | 'all';

const lookup: SymbolLookup = (id) => {
  const s = getSymbol(id);
  return s ? { def: s, techOptions: s.techOptions } : undefined;
};

export function PdfExportPanel({ project }: { project: Project }) {
  const activeSheetId = useUiStore((s) => s.activeSheetId);
  const sheetFilter = useUiStore((s) => s.sheetFilter);
  const [which, setWhich] = useState<Which>('marked');
  const [withLegend, setWithLegend] = useState(true);
  const [withSummary, setWithSummary] = useState(true);
  const [withSchedule, setWithSchedule] = useState(false);
  const [status, setStatus] = useState<{ busy: boolean; text: string; error?: boolean }>({
    busy: false,
    text: '',
  });

  const choices: { id: Which; label: string; sheets: Sheet[] }[] = [
    {
      id: 'marked',
      label: 'Sheets with markups',
      sheets: project.sheets.filter((s) => sheetHasMarkup(project, s.id)),
    },
    {
      id: 'current',
      label: 'This sheet',
      sheets: project.sheets.filter((s) => s.id === activeSheetId),
    },
  ];
  if (sheetFilter !== 'all') {
    choices.push({
      id: 'shown',
      label: 'Sheets shown in the sheet list',
      sheets: project.sheets.filter((s) => s.tags.includes(sheetFilter)),
    });
  }
  choices.push({ id: 'all', label: 'All sheets', sheets: project.sheets });

  const chosen = choices.find((c) => c.id === which) ?? choices[0];
  const ids = chosen.sheets.map((s) => s.id);
  const legendPossible = hasLegendContent(project, ids);
  const schedulePossible = hasScheduleContent(project, ids);
  const hasRuns = project.cableRuns.some((r) => ids.includes(r.sheetId));
  const unscaled = chosen.sheets.filter(
    (s) => !s.scale && project.cableRuns.some((r) => r.sheetId === s.id),
  );

  const run = async () => {
    setStatus({ busy: true, text: 'Building PDF…' });
    try {
      const { exportMarkedUpPdf } = await import('../export/pdfExport');
      const bytes = await exportMarkedUpPdf({
        project,
        sheetIds: ids,
        legend: withLegend && legendPossible,
        summary: withSummary && legendPossible,
        schedule: withSchedule && schedulePossible,
        pdfBytes: getDocumentBytes,
        // Schematic pages never get here (pdfExport draws them on blank pages).
        viewportTransform: async (s) =>
          (await getPage(s.documentId, s.pageIndex)).getViewport({ scale: 1 }).transform as Matrix,
        symbols: getSymbol,
        lookup,
        dateText: new Date().toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        }),
        onProgress: (done, total) =>
          setStatus({ busy: true, text: `Building PDF… page ${done} of ${total}` }),
      });
      const suffix = which === 'current' && chosen.sheets[0] ? ` ${chosen.sheets[0].name}` : '';
      downloadBlob(
        safeFileName(`${project.name} - marked up${suffix}`) + '.pdf',
        new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
      );
      setStatus({ busy: false, text: 'Saved to your Downloads folder.' });
    } catch (e) {
      console.error(e);
      setStatus({
        busy: false,
        error: true,
        text: `Couldn’t build the PDF: ${(e as Error).message || 'unknown error'}`,
      });
    }
  };

  return (
    <div className="pdf-export">
      <p className="panel-note">
        Downloads the original plan sheets with your devices, cable runs, measurements and markups
        drawn on them. Everything stays sharp at any zoom and prints at the sizes you drew.
      </p>
      <fieldset className="pdf-export-choices">
        <legend>Sheets</legend>
        {choices.map((c) => (
          <label key={c.id} className="radio-row">
            <input
              type="radio"
              name="pdf-sheets"
              checked={which === c.id}
              onChange={() => setWhich(c.id)}
              disabled={c.sheets.length === 0}
            />
            {c.label}{' '}
            <span className="muted">
              ({c.sheets.length === 1 && c.id === 'current' ? c.sheets[0].name : c.sheets.length})
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset className="pdf-export-choices">
        <legend>Pages at the end</legend>
        <label className="radio-row">
          <input
            type="checkbox"
            checked={withLegend && legendPossible}
            disabled={!legendPossible}
            onChange={(e) => setWithLegend(e.target.checked)}
          />
          Symbol legend <span className="muted">(symbols, letters, cable types)</span>
        </label>
        <label className="radio-row">
          <input
            type="checkbox"
            checked={withSummary && legendPossible}
            disabled={!legendPossible}
            onChange={(e) => setWithSummary(e.target.checked)}
          />
          Takeoff summary <span className="muted">(device counts, labor, cable footage)</span>
        </label>
        <label className="radio-row">
          <input
            type="checkbox"
            checked={withSchedule && schedulePossible}
            disabled={!schedulePossible}
            onChange={(e) => setWithSchedule(e.target.checked)}
          />
          Cable schedule{' '}
          <span className="muted">(every cable: label, type, from and to, ports, length)</span>
        </label>
      </fieldset>
      {legendPossible ? (
        <p className="panel-note">
          {withLegend && !withSummary
            ? `Legend only: no device counts, labor or footage totals. Good for a client copy.${
                hasRuns ? ' Cable labels on the sheets still show each run’s footage.' : ''
              } `
            : withSummary && !withLegend
              ? 'Without a legend, ANSI/J-STD-710 symbol letters on the sheets go unexplained. '
              : withLegend
                ? 'The legend explains every symbol and letter used, as ANSI/J-STD-710 asks. '
                : ''}
          {(withLegend || withSummary || withSchedule) &&
            'Sheets with devices or cables get a small “see last pages” note in the bottom-left corner.'}
        </p>
      ) : (
        <p className="panel-note">No devices or cable runs on these sheets, so no legend page.</p>
      )}
      {unscaled.length > 0 && (
        <p className="panel-note error-text">
          {unscaled.map((s) => s.name).join(', ')} {unscaled.length === 1 ? 'has' : 'have'} no
          scale, so cable labels there show no footage. Set the scale first.
        </p>
      )}
      <div className="takeoff-actions">
        <span className={`panel-note ${status.error ? 'error-text' : ''}`} role="status">
          {status.text}
        </span>
        <button
          className="primary"
          onClick={run}
          disabled={status.busy || chosen.sheets.length === 0}
        >
          {status.busy ? 'Building…' : 'Download PDF'}
        </button>
      </div>
    </div>
  );
}
