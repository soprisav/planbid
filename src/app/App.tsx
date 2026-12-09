import { EmptyPageHint } from '../panels/EmptyPageHint';
import { Notice } from '../panels/Notice';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CalibrateDialog } from '../panels/CalibrateDialog';
import { SheetNavigator } from '../panels/SheetNavigator';
import { SidePanel } from '../panels/SidePanel';
import { Toolbar } from '../panels/Toolbar';
import { ToolRail } from '../panels/ToolRail';
import { useProjectStore } from '../store/projectStore';
import { useActiveSheet } from '../store/selectors';
import { PLAN_ONLY_TOOLS, useUiStore, type ToolId } from '../store/uiStore';
import { isSchematic } from '../model/schematic';
import { finishDraft, undoDraftPoint } from '../tools/drawTools';
import {
  copySelection,
  cutSelection,
  deleteSelection,
  duplicateSelection,
  nudgeSelection,
  pasteClipboard,
  selectAllOnSheet,
} from '../tools/editSelection';
import { Viewer } from '../viewer/Viewer';
import { panActiveBy, zoomActiveBy } from '../viewer/viewActions';
import { ProjectFormatError } from '../model/migrations';
import type { MarkupKind } from '../model/types';
import { StartScreen } from '../panels/StartScreen';
import { ShortcutsDialog } from '../panels/ShortcutsDialog';
import { TakeoffView } from '../panels/TakeoffView';
import { useSaveStatus } from '../persistence/autosave';
import { openFile, openSample, openSavedProject, UserError } from './projects';

export function App() {
  const hasProject = useProjectStore((s) => s.project !== null);
  const sheetsCollapsed = useUiStore((s) => s.sheetsCollapsed);
  const panelCollapsed = useUiStore((s) => s.panelCollapsed);

  // If the page on screen goes away (undo or redo removed it), show the first sheet instead.
  const activeGone = useProjectStore((s) => {
    const id = useUiStore.getState().activeSheetId;
    return !!s.project && !!id && !s.project.sheets.some((x) => x.id === id);
  });
  useEffect(() => {
    if (!activeGone) return;
    const first = useProjectStore.getState().project?.sheets[0];
    useUiStore.getState().setActiveSheet(first?.id ?? null);
  }, [activeGone]);
  const sheet = useActiveSheet();
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  // While a file is held over the window the browser sends dragover every ~50 ms. Leaving the
  // window, or pressing Esc, doesn't always send a dragleave we can see, so the "Drop to open"
  // overlay hides itself once those events stop.
  const dragTimer = useRef<number | undefined>(undefined);
  const endDrag = useCallback(() => {
    window.clearTimeout(dragTimer.current);
    setDragOver(false);
  }, []);
  useEffect(() => () => window.clearTimeout(dragTimer.current), []);

  const run = useCallback(async (label: string, task: () => Promise<void>) => {
    setError(null);
    setLoading(label);
    try {
      await task();
    } catch (e) {
      console.error(e);
      setError(
        e instanceof UserError || e instanceof ProjectFormatError
          ? (e as Error).message
          : `Something went wrong: ${(e as Error)?.message ?? e}`,
      );
    } finally {
      setLoading(null);
    }
  }, []);
  const open = useCallback(
    (file: File) => run(`Opening ${file.name}…`, () => openFile(file)),
    [run],
  );
  const openSaved = useCallback(
    (id: string) => run('Opening project…', () => openSavedProject(id)),
    [run],
  );
  const trySample = useCallback(() => run('Opening the sample plan…', openSample), [run]);
  const saveError = useSaveStatus((s) => (s.state === 'error' ? s.error : null));

  // app.planbid.io/?sample opens the sample plan (the website's "Try it" button).
  // The address is cleaned up first, so reloading doesn't open it again.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('sample')) return;
    url.searchParams.delete('sample');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    queueMicrotask(() => void trySample()); // after this render, not inside it
  }, [trySample]);

  useKeyboardShortcuts();

  // Measuring, calibrating and cable runs need a plan: leave them when a schematic page opens.
  const tool = useUiStore((s) => s.tool);
  const onSchematic = isSchematic(sheet);
  useEffect(() => {
    if (onSchematic && PLAN_ONLY_TOOLS.includes(tool)) useUiStore.getState().setTool('select');
  }, [onSchematic, tool]);

  return (
    <div
      className={`app ${dragOver ? 'drag-over' : ''}`}
      onDragOver={(e) => {
        // Only files (a PDF or .planbid) dragged in from outside; not devices from the side panel.
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDragOver(true);
        window.clearTimeout(dragTimer.current);
        dragTimer.current = window.setTimeout(endDrag, 400);
      }}
      onDragLeave={(e) => e.currentTarget === e.target && endDrag()}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        endDrag();
        const f = e.dataTransfer.files[0];
        if (f) open(f);
      }}
    >
      <Toolbar onOpen={open} />
      {saveError && (
        <div className="banner error" role="alert">
          {saveError}
        </div>
      )}
      {error && (
        <div className="banner error" role="alert">
          {error}{' '}
          <button className="link-button" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}
      {hasProject ? (
        <main
          className={`workspace ${sheetsCollapsed ? 'sheets-collapsed' : ''} ${panelCollapsed ? 'panel-collapsed' : ''}`}
        >
          <ToolRail />
          {!sheetsCollapsed && <SheetNavigator />}
          <div className="viewer-wrap">
            {sheet && <Viewer key={sheet.id} sheet={sheet} />}
            <Notice />
            <EmptyPageHint />
          </div>
          <SidePanel />
        </main>
      ) : (
        <StartScreen onOpenFile={open} onOpenSaved={openSaved} onOpenSample={trySample} />
      )}
      {loading && <div className="loading-overlay">{loading}</div>}
      <CalibrateDialog />
      <TakeoffView />
      <ShortcutsDialog />
    </div>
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
      if (ui.pendingCalibration || ui.takeoffOpen || ui.shortcutsOpen) return;
      // ?: the shortcut cheat sheet (works on the start screen too).
      if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
        ui.setShortcutsOpen(true);
        e.preventDefault();
        return;
      }
      const store = useProjectStore.getState();
      const project = store.project;
      if (!project) return;

      // Undo / redo: Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z, Ctrl+Y.
      if (e.metaKey || e.ctrlKey) {
        const key = e.key.toLowerCase();
        // Cmd/Ctrl+D: duplicate (and never the browser's "bookmark this page").
        if (key === 'd') {
          e.preventDefault();
          duplicateSelection();
          return;
        }
        // Copy / cut / paste / select all. Copy and cut with nothing selected are left
        // to the browser.
        if (!e.shiftKey && (key === 'c' || key === 'x' || key === 'v' || key === 'a')) {
          if (ui.draft.length && key !== 'c') return;
          const done =
            key === 'c'
              ? copySelection()
              : key === 'x'
                ? cutSelection()
                : key === 'v'
                  ? pasteClipboard()
                  : selectAllOnSheet();
          if (done || key === 'v' || key === 'a') e.preventDefault();
          return;
        }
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

      // R / Shift+R rotates the selected device by 90°.
      if (e.key.toLowerCase() === 'r') {
        const d = project.devices.find((x) => x.id === ui.selectedId);
        if (d) {
          store.updateDevice(d.id, { rotation: (d.rotation + (e.shiftKey ? 270 : 90)) % 360 });
          e.preventDefault();
        }
        return;
      }
      // G: snap symbols to the grid, on/off.
      if (e.key.toLowerCase() === 'g') {
        ui.setGrid({ snap: !ui.grid.snap });
        e.preventDefault();
        return;
      }
      // S: the Symbol tool, with the last symbol you used.
      if (e.key.toLowerCase() === 's') {
        ui.setTool('symbol');
        e.preventDefault();
        return;
      }

      // M: the Markup tool; K / T / H jump straight to cloud, text, highlight.
      const markupKeys: Record<string, MarkupKind> = {
        k: 'cloud',
        t: 'text',
        h: 'highlight',
        f: 'pen',
      };
      const markupKey = markupKeys[e.key.toLowerCase()];
      if (markupKey || e.key.toLowerCase() === 'm') {
        if (markupKey) ui.pickMarkupKind(markupKey);
        else ui.setTool('markup');
        e.preventDefault();
        return;
      }

      const tools: Record<string, ToolId> = {
        v: 'select',
        c: 'calibrate',
        l: 'length',
        p: 'polyline',
        a: 'area',
        w: 'cable',
      };
      const toolKey = tools[e.key.toLowerCase()];
      const onSchematic = isSchematic(project.sheets.find((s) => s.id === ui.activeSheetId));
      if (toolKey && onSchematic && PLAN_ONLY_TOOLS.includes(toolKey)) return;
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
          if (ui.placingBatch) ui.setPlacingBatch(null);
          else if (ui.connectFromId) ui.setConnectFrom(null);
          else if (ui.draft.length) ui.setDraft([]);
          // Placing devices or gear: one Esc ends it (the box just placed stays selected).
          else if (ui.tool === 'symbol') ui.setTool('select');
          else if (ui.selectedIds.length) ui.select(null);
          else ui.setTool('select');
          break;
        case 'Delete':
        case 'Backspace':
          // While drawing, Backspace removes the last point; otherwise it deletes the selection.
          if (undoDraftPoint()) break;
          deleteSelection();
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
        case 'ArrowLeft':
        case 'ArrowRight':
        case 'ArrowUp':
        case 'ArrowDown': {
          // Nudge the selection; with nothing movable selected, pan instead.
          if (nudgeSelection(e.key, e.shiftKey)) break;
          const step = e.shiftKey ? 320 : 80;
          const dir = {
            ArrowLeft: [1, 0],
            ArrowRight: [-1, 0],
            ArrowUp: [0, 1],
            ArrowDown: [0, -1],
          }[e.key]!;
          panActiveBy(dir[0] * step, dir[1] * step);
          break;
        }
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
