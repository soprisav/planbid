/**
 * Backup reminder. Projects live in browser storage, which browsers can clear (Safari
 * after about a week without a visit). Once a project holds real work, PlanBid nudges
 * the user to export a .planbid file now and then.
 *
 * When each project was last exported, and "Later" snoozes, are browser preferences in
 * localStorage, not project data: they describe this browser's copy, not the project.
 */

import { create } from 'zustand';

const KEY = 'planbid.backup';
const DAY = 24 * 60 * 60 * 1000;
/** Items (devices, runs, measurements, markups) before a project counts as real work. */
export const MIN_ITEMS = 10;
/** How old the last backup may get, with changes since, before reminding again. */
export const STALE_AFTER = 3 * DAY;
/** How long "Later" hides the reminder. */
export const SNOOZE_FOR = DAY;

interface Saved {
  /** Project id → last export time (ms). */
  exported: Record<string, number>;
  /** Project id → hide the reminder until (ms). */
  snoozed: Record<string, number>;
}

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>;
    return { exported: s.exported ?? {}, snoozed: s.snoozed ?? {} };
  } catch {
    return { exported: {}, snoozed: {} };
  }
}

export const useBackupState = create<Saved>(() => load());

function update(fn: (s: Saved) => Saved) {
  const next = fn(useBackupState.getState());
  useBackupState.setState(next, true);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private browsing or full storage: the reminder just won't remember.
  }
}

export function markExported(projectId: string, now = Date.now()): void {
  update((s) => ({ ...s, exported: { ...s.exported, [projectId]: now } }));
}

export function snooze(projectId: string, now = Date.now()): void {
  update((s) => ({ ...s, snoozed: { ...s.snoozed, [projectId]: now + SNOOZE_FOR } }));
}

/** Pure: should the reminder show for this project right now? */
export function needsBackup(
  p: { id: string; updatedAt: string; itemCount: number },
  s: Saved,
  now = Date.now(),
): boolean {
  if (p.itemCount < MIN_ITEMS) return false;
  if ((s.snoozed[p.id] ?? 0) > now) return false;
  const last = s.exported[p.id];
  if (last === undefined) return true;
  return Date.parse(p.updatedAt) > last && now - last > STALE_AFTER;
}
