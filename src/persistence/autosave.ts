/**
 * Autosave: whenever the project changes, write it to IndexedDB shortly after.
 * View state (active sheet, zoom) is saved too, on a slower timer, so reopening
 * a project puts you back where you were.
 */

import { create } from 'zustand';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { saveProjectRecord } from './db';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export const useSaveStatus = create<{
  state: SaveState;
  savedAt: Date | null;
  error: string | null;
}>(() => ({ state: 'idle', savedAt: null, error: null }));

const PROJECT_DELAY_MS = 600;
const VIEW_DELAY_MS = 2000;

let timer: number | null = null;
let started = false;

/** Save the open project right now (e.g. before closing it). */
export async function flushSave(): Promise<void> {
  if (timer !== null) {
    window.clearTimeout(timer);
    timer = null;
  }
  const project = useProjectStore.getState().project;
  if (!project) return;
  const ui = useUiStore.getState();
  useSaveStatus.setState({ state: 'saving' });
  try {
    await saveProjectRecord({
      id: project.id,
      project,
      ui: { activeSheetId: ui.activeSheetId, views: ui.views },
      savedAt: new Date().toISOString(),
    });
    useSaveStatus.setState({ state: 'saved', savedAt: new Date(), error: null });
  } catch (e) {
    console.error('Autosave failed', e);
    const quota = e instanceof DOMException && e.name === 'QuotaExceededError';
    useSaveStatus.setState({
      state: 'error',
      error: quota
        ? 'Browser storage is full. Export a .planbid file to keep your work.'
        : 'Couldn’t save. Export a .planbid file to keep your work.',
    });
  }
}

function schedule(delay: number) {
  if (timer !== null) window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    timer = null;
    void flushSave();
  }, delay);
}

export function startAutosave(): void {
  if (started) return;
  started = true;

  useProjectStore.subscribe((s, prev) => {
    if (s.project && s.project !== prev.project) schedule(PROJECT_DELAY_MS);
  });
  useUiStore.subscribe((s, prev) => {
    if (!useProjectStore.getState().project) return;
    if (s.views !== prev.views || s.activeSheetId !== prev.activeSheetId) {
      if (timer === null) schedule(VIEW_DELAY_MS);
    }
  });
  // Best effort when the tab is hidden or closed.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && timer !== null) void flushSave();
  });
}
