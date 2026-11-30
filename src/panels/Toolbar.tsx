import { useRef } from 'react';
import { zoomPercent } from '../core/viewport';
import { useProjectStore } from '../store/projectStore';
import { useUiStore, type ToolId } from '../store/uiStore';
import { zoomActiveBy } from '../viewer/viewActions';

const TOOLS: { id: ToolId; label: string; key: string; title: string }[] = [
  { id: 'select', label: 'Select', key: 'V', title: 'Select and edit measurements; drag to pan' },
  {
    id: 'calibrate',
    label: 'Calibrate',
    key: 'C',
    title: 'Set the sheet scale from a known dimension',
  },
  { id: 'length', label: 'Length', key: 'L', title: 'Measure a straight length' },
  { id: 'polyline', label: 'Polyline', key: 'P', title: 'Measure a run with turns' },
  { id: 'area', label: 'Area', key: 'A', title: 'Measure an area (square feet)' },
];

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? '⌘' : 'Ctrl+';

export function Toolbar({ onOpen }: { onOpen: (file: File) => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const projectName = useProjectStore((s) => s.project?.name);
  const tool = useUiStore((s) => s.tool);
  const setTool = useUiStore((s) => s.setTool);
  const zoom = useUiStore((s) => (s.activeSheetId ? s.views[s.activeSheetId]?.zoom : undefined));
  const requestFit = useUiStore((s) => s.requestFit);
  const canUndo = useProjectStore((s) => s.history.past.length > 0);
  const canRedo = useProjectStore((s) => s.history.future.length > 0);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);

  return (
    <header className="toolbar">
      <div className="brand">PlanBid</div>
      <button onClick={() => fileInput.current?.click()} title="Open a PDF plan set">
        Open PDF
      </button>
      <input
        ref={fileInput}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onOpen(f);
          e.target.value = '';
        }}
      />
      {projectName && <span className="project-name">{projectName}</span>}

      {projectName && (
        <>
          <div className="toolbar-group" role="group" aria-label="Tools">
            {TOOLS.map((t) => (
              <button
                key={t.id}
                className={tool === t.id ? 'active' : ''}
                aria-pressed={tool === t.id}
                onClick={() => setTool(t.id)}
                title={`${t.title} (${t.key})`}
              >
                {t.label} <kbd>{t.key}</kbd>
              </button>
            ))}
          </div>
          <div className="toolbar-group" role="group" aria-label="History">
            <button onClick={undo} disabled={!canUndo} title={`Undo (${MOD}Z)`} aria-label="Undo">
              ↶
            </button>
            <button
              onClick={redo}
              disabled={!canRedo}
              title={`Redo (${MOD}${isMac ? '⇧Z' : 'Y'})`}
              aria-label="Redo"
            >
              ↷
            </button>
          </div>
          <div className="toolbar-group" role="group" aria-label="Zoom">
            <button onClick={() => zoomActiveBy(1 / 1.25)} title="Zoom out (-)">
              −
            </button>
            <span className="zoom-readout">{zoom ? `${Math.round(zoomPercent(zoom))}%` : '—'}</span>
            <button onClick={() => zoomActiveBy(1.25)} title="Zoom in (+)">
              +
            </button>
            <button onClick={requestFit} title="Fit sheet to window (0)">
              Fit
            </button>
          </div>
        </>
      )}
    </header>
  );
}
