import { CloseIcon } from './Icons';
import { exportProject } from '../app/projects';
import { needsBackup, snooze, useBackupState } from '../persistence/backupReminder';
import { useProjectStore } from '../store/projectStore';

/**
 * A slim amber chip in the top bar, beside "Saved", once there's work to lose: saving a
 * .planbid file is the only backup, since browsers can clear stored data. × snoozes it.
 */
export function BackupReminder() {
  const info = useProjectStore((s) => {
    const p = s.project;
    if (!p) return null;
    const itemCount =
      p.devices.length + p.cableRuns.length + p.measurements.length + p.markups.length;
    return `${p.id}|${p.updatedAt}|${itemCount}`; // a string, so the selector stays stable
  });
  const saved = useBackupState();
  if (!info) return null;
  const [id, updatedAt, count] = info.split('|');
  if (!needsBackup({ id, updatedAt, itemCount: Number(count) }, saved)) return null;

  return (
    <span className="backup-chip" role="status">
      <button
        className="backup-chip-save"
        onClick={exportProject}
        title="This takeoff lives only in this browser, and browsers can clear stored data (Safari after a week without a visit). Save a .planbid file to keep it safe."
      >
        <BackupIcon />
        <span className="backup-chip-text">Save a backup</span>
      </button>
      <button
        className="backup-chip-later"
        onClick={() => snooze(id)}
        aria-label="Remind me later"
        title="Remind me later"
      >
        <CloseIcon size={12} />
      </button>
    </span>
  );
}

/** A down arrow into a tray: "save a file". */
function BackupIcon() {
  return (
    <svg
      className="ui-icon"
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8 2.5v7M5 6.75 8 9.75l3-3M2.75 10.5v2.25h10.5V10.5" />
    </svg>
  );
}
