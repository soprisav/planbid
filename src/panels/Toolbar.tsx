import { BackupReminder } from './BackupReminder';
import { HelpIcon } from './Icons';
import { useRef, useState } from 'react';
import { feedbackHref } from '../app/feedback';
import { OPEN_FILE_ACCEPT } from '../app/fileAccept';
import { closeProject, exportProject } from '../app/projects';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { useSaveStatus } from '../persistence/autosave';
import { nextTheme, useTheme, type ThemePref } from '../app/theme';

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
          <BackupReminder />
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
          accept={OPEN_FILE_ACCEPT}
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
        <ThemeButton />
        {projectName && (
          <button
            className="icon-tool shortcuts-button"
            onClick={() => useUiStore.getState().setShortcutsOpen(true)}
            title="Keyboard shortcuts (?)"
            aria-label="Keyboard shortcuts"
          >
            <HelpIcon />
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

const THEME_LABEL: Record<ThemePref, string> = {
  auto: 'Auto (follows your system setting)',
  light: 'Light',
  dark: 'Dark',
};

/** Cycles Auto → Light → Dark. The icon shows the current choice. */
function ThemeButton() {
  const pref = useTheme((s) => s.pref);
  const setPref = useTheme((s) => s.setPref);
  const next = nextTheme(pref);
  return (
    <button
      className="icon-tool"
      onClick={() => setPref(next)}
      title={`Appearance: ${THEME_LABEL[pref]}. Click for ${THEME_LABEL[next].split(' (')[0]}.`}
      aria-label={`Appearance: ${THEME_LABEL[pref]}`}
    >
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
        {pref === 'light' && (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </>
        )}
        {pref === 'dark' && <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />}
        {pref === 'auto' && (
          <>
            <circle cx="12" cy="12" r="8" />
            <path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" />
          </>
        )}
      </svg>
    </button>
  );
}
