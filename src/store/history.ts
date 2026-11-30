/**
 * Undo/redo as a pair of snapshot stacks. Project objects are immutable, so a
 * snapshot is just a reference: cheap to keep 100 of them.
 */

export interface History<T> {
  past: T[];
  future: T[];
}

export const HISTORY_LIMIT = 100;

export function emptyHistory<T>(): History<T> {
  return { past: [], future: [] };
}

/** Record `present` before a change. Any redo steps are discarded. */
export function record<T>(h: History<T>, present: T, limit = HISTORY_LIMIT): History<T> {
  const past = [...h.past, present];
  return { past: past.length > limit ? past.slice(past.length - limit) : past, future: [] };
}

export function undo<T>(h: History<T>, present: T): { history: History<T>; present: T } | null {
  if (h.past.length === 0) return null;
  const prev = h.past[h.past.length - 1];
  return { history: { past: h.past.slice(0, -1), future: [present, ...h.future] }, present: prev };
}

export function redo<T>(h: History<T>, present: T): { history: History<T>; present: T } | null {
  if (h.future.length === 0) return null;
  const next = h.future[0];
  return { history: { past: [...h.past, present], future: h.future.slice(1) }, present: next };
}
