import { useCallback, useEffect, useState } from 'react';
import { CalibrateDialog } from '../panels/CalibrateDialog';
import { MeasurementsPanel } from '../panels/MeasurementsPanel';
import { ScalePanel } from '../panels/ScalePanel';
import { SheetNavigator } from '../panels/SheetNavigator';
import { Toolbar } from '../panels/Toolbar';
import { useProjectStore } from '../store/projectStore';
import { useActiveSheet } from '../store/selectors';
import { useUiStore, type ToolId } from '../store/uiStore';
import { finishDraft, undoDraftPoint } from '../tools/drawTools';
import { Viewer } from '../viewer/Viewer';
import { zoomActiveBy } from '../viewer/viewActions';
import { openPdfFile } from './openPdf';

export function App() {
  const hasProject = useProjectStore((s) => s.project !== null);
  const sheet = useActiveSheet();
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const open = useCallback(async (file: File) => {
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      setError(`"${file.name}" isn't a PDF.`);
      return;
    }
    setError(null);
    setLoading(`Opening ${file.name}…`);
    try {
      await openPdfFile(file);
    } catch (e) {
      console.error(e);
      setError(`Couldn't open "${file.name}". Is it a valid, unlocked PDF?`);
    } finally {
      setLoading(null);
    }
  }, []);

  useKeyboardShortcuts();

  return (
    <div
      className={`app ${dragOver ? 'drag-over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const f = e.dataTransfer.files[0];
        if (f) open(f);
      }}
    >
      <Toolbar onOpen={open} />
      {error && (
        <div className="banner error" role="alert">
          {error}{' '}
          <button className="link-button" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}
      {hasProject ? (
        <main className="workspace">
          <SheetNavigator />
          <div className="viewer-wrap">{sheet && <Viewer key={sheet.id} sheet={sheet} />}</div>
          <aside className="side-panel">
            <ScalePanel />
            <MeasurementsPanel />
          </aside>
        </main>
      ) : (
        <EmptyState onOpen={open} />
      )}
      {loading && <div className="loading-overlay">{loading}</div>}
      <CalibrateDialog />
    </div>
  );
}

function EmptyState({ onOpen }: { onOpen: (f: File) => void }) {
  return (
    <main className="empty-state">
      <h1>Open a plan set to start a takeoff</h1>
      <p>Drag a PDF here, or</p>
      <label className="button primary">
        Choose a PDF…
        <input
          type="file"
          accept="application/pdf,.pdf"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onOpen(f);
            e.target.value = '';
          }}
        />
      </label>
      <p className="privacy-note">Your files stay on this device. Nothing is uploaded.</p>
      <p className="privacy-note">
        Heads up: saving projects arrives in the next milestones. For now, a reload clears your
        work.
      </p>
    </main>
  );
}

function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  return (
    !!t &&
    (t.tagName === 'INPUT' ||
      t.tagName === 'TEXTAREA' ||
      t.tagName === 'SELECT' ||
      t.isContentEditable)
  );
}

function useKeyboardShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || e.altKey) return;
      const ui = useUiStore.getState();
      if (ui.pendingCalibration) return;
      const store = useProjectStore.getState();
      const project = store.project;
      if (!project) return;

      // Undo / redo: Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z, Ctrl+Y.
      if (e.metaKey || e.ctrlKey) {
        const key = e.key.toLowerCase();
        if (key === 'z' || key === 'y') {
          e.preventDefault();
          // While drawing, undo removes the last placed point first.
          if (key === 'z' && !e.shiftKey && undoDraftPoint()) return;
          ui.setDraft([]);
          if (key === 'y' || e.shiftKey) store.redo();
          else store.undo();
        }
        return;
      }

      const tools: Record<string, ToolId> = {
        v: 'select',
        c: 'calibrate',
        l: 'length',
        p: 'polyline',
        a: 'area',
      };
      const toolKey = tools[e.key.toLowerCase()];
      if (toolKey) {
        ui.setTool(toolKey);
        e.preventDefault();
        return;
      }

      switch (e.key) {
        case 'Enter':
          if (!finishDraft()) return;
          break;
        case 'Escape':
          if (ui.draft.length) ui.setDraft([]);
          else if (ui.selectedId) ui.select(null);
          else ui.setTool('select');
          break;
        case 'Delete':
        case 'Backspace':
          // While drawing, Backspace removes the last point; otherwise it deletes the selection.
          if (undoDraftPoint()) break;
          if (ui.selectedId) {
            store.removeMeasurement(ui.selectedId);
            ui.select(null);
          }
          break;
        case '+':
        case '=':
          zoomActiveBy(1.25);
          break;
        case '-':
        case '_':
          zoomActiveBy(1 / 1.25);
          break;
        case '0':
          ui.requestFit();
          break;
        case 'PageDown':
        case 'PageUp': {
          const i = project.sheets.findIndex((s) => s.id === ui.activeSheetId);
          const next = project.sheets[i + (e.key === 'PageDown' ? 1 : -1)];
          if (next) ui.setActiveSheet(next.id);
          break;
        }
        default:
          return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
