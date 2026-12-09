import { useEffect, useState } from 'react';
import { FEEDBACK_EMAIL, feedbackHref } from '../app/feedback';
import { OPEN_FILE_ACCEPT } from '../app/fileAccept';
import { deleteSavedProject, listProjects } from '../app/projects';
import type { ProjectSummary } from '../persistence/db';
import { CloseIcon } from './Icons';

function relativeTime(iso: string): string {
  const then = new Date(iso);
  const mins = Math.round((Date.now() - then.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;
  return then.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

interface Props {
  onOpenFile: (f: File) => void;
  onOpenSaved: (id: string) => void;
  onOpenSample: () => void;
}

export function StartScreen({ onOpenFile, onOpenSaved, onOpenSample }: Props) {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);

  const refresh = () =>
    listProjects()
      .then(setProjects)
      .catch((e) => {
        console.error(e);
        setLoadError(true);
        setProjects([]);
      });
  useEffect(() => {
    void refresh();
  }, []);

  return (
    <main className="start-screen">
      <section className="start-open">
        <h1>Open a plan set to start a takeoff</h1>
        <p>Drag a PDF or .planbid file here, or</p>
        <label className="button primary">
          Choose a file…
          <input
            type="file"
            accept={OPEN_FILE_ACCEPT}
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onOpenFile(f);
              e.target.value = '';
            }}
          />
        </label>
        <p className="privacy-note">Your files stay on this device. Nothing is uploaded.</p>
        <div className="try-sample">
          <span>No plans handy?</span>
          <button onClick={onOpenSample}>Open a sample plan</button>
          <span className="panel-note">A fictional house, ready to mark up.</span>
        </div>
      </section>

      <section className="recent">
        <h2>Recent projects</h2>
        {loadError && (
          <p className="panel-note">
            This browser isn’t letting PlanBid store projects (private browsing can do this). You
            can still work and export .planbid files.
          </p>
        )}
        {projects === null ? (
          <p className="panel-note">Loading…</p>
        ) : projects.length === 0 ? (
          !loadError && (
            <p className="panel-note">
              Projects you open are saved in this browser automatically and will appear here.
            </p>
          )
        ) : (
          <ul className="recent-list">
            {projects.map((p) => (
              <li key={p.id}>
                <button className="recent-open" onClick={() => onOpenSaved(p.id)}>
                  <span className="recent-name">{p.name}</span>
                  <span className="recent-meta">
                    {plural(p.sheetCount, 'sheet')} · {plural(p.deviceCount, 'device')} ·{' '}
                    {plural(p.measurementCount, 'measurement')} · {relativeTime(p.updatedAt)}
                  </span>
                </button>
                {confirmDelete === p.id ? (
                  <span className="recent-confirm">
                    Delete from this browser?
                    <button
                      className="danger"
                      onClick={async () => {
                        await deleteSavedProject(p.id);
                        setConfirmDelete(null);
                        await refresh();
                      }}
                    >
                      Delete
                    </button>
                    <button onClick={() => setConfirmDelete(null)}>Keep</button>
                  </span>
                ) : (
                  <button
                    className="icon-button"
                    aria-label={`Delete ${p.name}`}
                    title="Delete from this browser"
                    onClick={() => setConfirmDelete(p.id)}
                  >
                    <CloseIcon />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="panel-note">
          Projects are stored in this browser only. Browsers can clear stored data, especially
          Safari after a week without visiting, so use <strong>Export</strong> to save a .planbid
          file as a backup or to move a project to another computer.
        </p>
        <p className="panel-note start-feedback">
          Questions, bugs or ideas? Email <a href={feedbackHref()}>{FEEDBACK_EMAIL}</a>. PlanBid has
          no tracking, so hearing from you is how it gets better.
        </p>
      </section>
    </main>
  );
}
