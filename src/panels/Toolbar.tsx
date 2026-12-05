import { useRef, useState } from 'react';
import { feedbackHref } from '../app/feedback';
import { closeProject, exportProject } from '../app/projects';
import { zoomPercent } from '../core/viewport';
import { useProjectStore } from '../store/projectStore';
import { useUiStore, type ToolId } from '../store/uiStore';
import { useSaveStatus } from '../persistence/autosave';
import { zoomActiveBy } from '../viewer/viewActions';

const MEASURE_TOOLS: ToolId[] = ['length', 'polyline', 'area'];

/** Toolbar buttons. `tools` lists every tool a button stands for (the first is its default). */
const TOOLS: { id: string; tools: ToolId[]; label: string; key: string; title: string }[] = [
  {
    id: 'select',
    tools: ['select'],
    label: 'Select',
    key: 'V',
    title: 'Select and edit measurements, devices, cables and markups; drag to pan',
  },
  {
    id: 'calibrate',
    tools: ['calibrate'],
    label: 'Calibrate',
    key: 'C',
    title: 'Set the sheet scale from a known dimension',
  },
  {
    id: 'measure',
    tools: MEASURE_TOOLS,
    label: 'Measure',
    key: 'L',
    title: 'Length (L), polyline (P) or area (A): pick in the panel',
  },
  {
    id: 'symbol',
    tools: ['symbol'],
    label: 'Symbols',
    key: 'S',
    title: 'Place device symbols (pick one in the panel)',
  },
  {
    id: 'cable',
    tools: ['cable'],
    label: 'Cable',
    key: 'W',
    title: 'Draw cable runs (pick the cable type in the panel)',
  },
  {
    id: 'markup',
    tools: ['markup'],
    label: 'Markup',
    key: 'M',
    title: 'Clouds, arrows, lines, boxes, text and highlights (pick one in the panel)',
  },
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
      {projectName ? (
        <button
          className="brand brand-button"
          onClick={() => void closeProject()}
          title="Back to your projects"
        >
          <img className="brand-mark" src="/favicon.svg" alt="" width="24" height="24" />
          PlanBid
        </button>
      ) : (
        <div className="brand">
          <img className="brand-mark" src="/favicon.svg" alt="" width="24" height="24" />
          PlanBid
        </div>
      )}
      <button
        className={projectName ? 'open-in-project' : ''}
        onClick={() => fileInput.current?.click()}
        title="Open a PDF plan set or a .planbid project file"
      >
        Open
      </button>
      <input
        ref={fileInput}
        type="file"
        accept="application/pdf,.pdf,.planbid"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onOpen(f);
          e.target.value = '';
        }}
      />
      {projectName && (
        <>
          <ProjectName name={projectName} />
          <button
            onClick={exportProject}
            title="Download this project as a .planbid file (backup or share)"
          >
            Export
          </button>
          <button
            onClick={() => useUiStore.getState().setTakeoffOpen(true)}
            title="Marked-up PDF, legend, device counts, cable footage and CSV"
          >
            Publish
          </button>
          <SaveIndicator />
        </>
      )}

      {!projectName && (
        <a
          className="button toolbar-feedback"
          href={feedbackHref()}
          title="Questions, bugs, ideas: opens your mail app"
        >
          <MailIcon />
          Feedback
        </a>
      )}

      {projectName && (
        <>
          <div className="toolbar-group" role="group" aria-label="Tools">
            {TOOLS.map((t) => {
              const active = t.tools.includes(tool);
              return (
                <button
                  key={t.id}
                  className={active ? 'active' : ''}
                  aria-pressed={active}
                  onClick={() => !active && setTool(t.tools[0])}
                  title={`${t.title} (${t.key})`}
                >
                  {t.label} <kbd>{t.key}</kbd>
                </button>
              );
            })}
          </div>
          <div className="toolbar-group" role="group" aria-label="History">
            <button
              className="icon-tool"
              onClick={undo}
              disabled={!canUndo}
              title={`Undo (${MOD}Z)`}
              aria-label="Undo"
            >
              <UndoIcon />
            </button>
            <button
              className="icon-tool"
              onClick={redo}
              disabled={!canRedo}
              title={`Redo (${MOD}${isMac ? '⇧Z' : 'Y'})`}
              aria-label="Redo"
            >
              <UndoIcon flip />
            </button>
            <button
              className="icon-tool shortcuts-button"
              onClick={() => useUiStore.getState().setShortcutsOpen(true)}
              title="Keyboard shortcuts (?)"
              aria-label="Keyboard shortcuts"
            >
              ?
            </button>
            <a
              className="button icon-tool"
              href={feedbackHref()}
              title="Send feedback: questions, bugs, ideas (opens your mail app)"
              aria-label="Send feedback"
            >
              <MailIcon />
            </a>
          </div>
          <div className="toolbar-group zoom-group" role="group" aria-label="Zoom">
            <button
              className="zoom-step"
              onClick={() => zoomActiveBy(1 / 1.25)}
              title="Zoom out (-)"
            >
              −
            </button>
            <span className="zoom-readout">{zoom ? `${Math.round(zoomPercent(zoom))}%` : '—'}</span>
            <button className="zoom-step" onClick={() => zoomActiveBy(1.25)} title="Zoom in (+)">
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

/** Click to rename; Enter saves, Esc cancels. */
function ProjectName({ name }: { name: string }) {
  const rename = useProjectStore((s) => s.renameProject);
  const [editing, setEditing] = useState<string | null>(null);
  if (editing === null) {
    return (
      <button className="project-name" onClick={() => setEditing(name)} title="Rename project">
        <span className="project-name-text">{name}</span>
        <svg
          className="pencil"
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 20h4L19 9l-4-4L4 16v4z" />
          <path d="M13.5 6.5l4 4" />
        </svg>
      </button>
    );
  }
  const commit = () => {
    rename(editing);
    setEditing(null);
  };
  return (
    <input
      className="project-name-input"
      aria-label="Project name"
      autoFocus
      value={editing}
      onChange={(e) => setEditing(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') setEditing(null);
      }}
    />
  );
}

function SaveIndicator() {
  const { state, error } = useSaveStatus();
  if (state === 'error') {
    return (
      <span className="save-status error" role="alert" title={error ?? ''}>
        Not saved
      </span>
    );
  }
  const text = state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : '';
  return (
    <span
      className={`save-status ${state}`}
      aria-live="polite"
      title={state === 'saved' ? 'All changes saved in this browser' : 'Saving…'}
    >
      <span className="save-dot" aria-hidden="true" />
      <span className="save-text">{text}</span>
    </span>
  );
}

function MailIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </svg>
  );
}

/** Curved arrow back (undo) or, flipped, forward (redo). */
function UndoIcon({ flip = false }: { flip?: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={flip ? { transform: 'scaleX(-1)' } : undefined}
    >
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  );
}
