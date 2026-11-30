/**
 * UI state: temporary, never saved, never undoable (zoom, active tool, the
 * half-drawn measurement, selection).
 */

import { create } from 'zustand';
import type { Point } from '../core/geometry';
import type { View } from '../core/viewport';
import type { Id } from '../model/types';

export type ToolId = 'pan' | 'calibrate' | 'measure';

/** Two clicked points waiting for the user to type a real distance. */
export interface PendingCalibration {
  sheetId: Id;
  a: Point;
  b: Point;
}

interface UiState {
  activeSheetId: Id | null;
  tool: ToolId;
  /** Points placed so far for the tool in progress. */
  draft: Point[];
  /** Live cursor position in sheet space (for the rubber-band preview). */
  cursor: Point | null;
  selectedId: Id | null;
  /** Remembered view per sheet, so switching sheets keeps your place. */
  views: Record<Id, View>;
  pendingCalibration: PendingCalibration | null;
  /** Bumped to ask the viewer to fit the sheet to the window. */
  fitRequest: number;

  setActiveSheet: (id: Id | null) => void;
  setTool: (tool: ToolId) => void;
  setDraft: (draft: Point[]) => void;
  setCursor: (p: Point | null) => void;
  select: (id: Id | null) => void;
  setView: (sheetId: Id, view: View) => void;
  setPendingCalibration: (c: PendingCalibration | null) => void;
  requestFit: () => void;
  reset: () => void;
}

const initial = {
  activeSheetId: null,
  tool: 'pan' as ToolId,
  draft: [],
  cursor: null,
  selectedId: null,
  views: {},
  pendingCalibration: null,
  fitRequest: 0,
};

export const useUiStore = create<UiState>((set) => ({
  ...initial,
  setActiveSheet: (activeSheetId) => set({ activeSheetId, draft: [], selectedId: null }),
  setTool: (tool) => set({ tool, draft: [] }),
  setDraft: (draft) => set({ draft }),
  setCursor: (cursor) => set({ cursor }),
  select: (selectedId) => set({ selectedId }),
  setView: (sheetId, view) => set((s) => ({ views: { ...s.views, [sheetId]: view } })),
  setPendingCalibration: (pendingCalibration) => set({ pendingCalibration }),
  requestFit: () => set((s) => ({ fitRequest: s.fitRequest + 1 })),
  reset: () => set(initial),
}));
