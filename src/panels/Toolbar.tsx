import { useRef, useState } from 'react';
import { feedbackHref } from '../app/feedback';
import { closeProject, exportProject } from '../app/projects';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { useSaveStatus } from '../persistence/autosave';

export function Toolbar({ onOpen }: { onOpen: (file: File) => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const projectName = useProjectStore((s) => s.project?.name);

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
      {projectName && (
        <>
          <ProjectName name={projectName} />
          <SaveIndicator />
        </>
      )}
      <div className="toolbar-group" role="group" aria-label="File">
        <button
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
            <button
              onClick={exportProject}
              title="Download this project as a .planbid file (backup or share)"
            >
              Export
            </button>
            <button
              className="primary"
              onClick={() => useUiStore.getState().setTakeoffOpen(true)}
              title="Marked-up PDF, legend, device counts, cable footage and CSV"
            >
              Publish
            </button>
          </>
        )}
      </div>
      <div className="toolbar-group" role="group" aria-label="Help">
        {projectName && (
          <button
            className="icon-tool shortcuts-button"
            onClick={() => useUiStore.getState().setShortcutsOpen(true)}
            title="Keyboard shortcuts (?)"
            aria-label="Keyboard shortcuts"
          >
            ?
          </button>
        )}
        <a
          className={`button toolbar-feedback ${projectName ? 'icon-tool' : ''}`}
          href={feedbackHref()}
          title="Send feedback: questions, bugs, ideas (opens your mail app)"
          aria-label="Send feedback"
        >
          <MailIcon />
          {!projectName && 'Feedback'}
        </a>
      </div>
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
