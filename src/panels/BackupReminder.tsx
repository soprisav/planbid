import { exportProject } from '../app/projects';
import { needsBackup, snooze, useBackupState } from '../persistence/backupReminder';
import { useProjectStore } from '../store/projectStore';

/** A small card, bottom centre, asking for a .planbid backup once there's work to lose. */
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
    <div className="backup-reminder" role="status">
      <p>
        <strong>Save a backup file.</strong> This takeoff lives only in this browser, and browsers
        can clear stored data (Safari after a week without a visit).
      </p>
      <div className="backup-reminder-actions">
        <button className="primary" onClick={exportProject}>
          Save backup
        </button>
        <button onClick={() => snooze(id)}>Later</button>
      </div>
    </div>
  );
}
