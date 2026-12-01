/**
 * UI state: temporary, never saved, never undoable (zoom, active tool, the
 * half-drawn measurement, selection).
 */

import { create } from 'zustand';
import type { Point } from '../core/geometry';
import type { View } from '../core/viewport';
import type { Id, MarkupKind, SheetTag } from '../model/types';

export type ToolId =
  'select' | 'calibrate' | 'length' | 'polyline' | 'area' | 'symbol' | 'markup' | 'cable';

/** Tools that place points on the sheet. */
export const DRAWING_TOOLS: readonly ToolId[] = [
  'calibrate',
  'length',
  'polyline',
  'area',
  'markup',
  'cable',
];

/** Magnifier shown while dragging a point, so a finger or cursor doesn't hide it. */
export interface Loupe {
  /** Where the pointer is, in viewer (screen) pixels. */
  screen: Point;
  /** The exact sheet point being placed. */
  sheet: Point;
  /** The shape being edited, drawn inside the loupe for reference. */
  points: Point[];
  closed: boolean;
}

/** Two clicked points waiting for the user to type a real distance. */
export interface PendingCalibration {
  sheetId: Id;
  a: Point;
  b: Point;
}

/** Style used for new markups (and remembered from the last edit). */
export interface MarkupDefaults {
  color: string;
  highlightColor: string;
  /** Line weight in points on paper. */
  width: number;
  /** Text size in points on paper. */
  fontSize: number;
}

/** The text box being typed into: a new text markup, or an existing one being edited. */
export interface TextEdit {
  sheetId: Id;
  position: Point;
  /** null while creating a new one. */
  markupId: Id | null;
  text: string;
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
  loupe: Loupe | null;
  /** The symbol placed by the Symbol tool. */
  activeSymbolId: string | null;
  /** Room/system applied to newly placed devices (blank = none / the symbol's default). */
  stickyRoom: string;
  stickySystem: string;
  /** Which sheet type the sheet list is filtered to. */
  sheetFilter: SheetTag | 'all';
  /** The cable type the Cable tool draws (null = the project's first type). */
  activeCableTypeId: Id | null;
  /** What the Markup tool draws. */
  markupKind: MarkupKind;
  markupDefaults: MarkupDefaults;
  textEdit: TextEdit | null;
  /** Bumped to ask the viewer to fit the sheet to the window. */
  fitRequest: number;

  setActiveSheet: (id: Id | null) => void;
  setTool: (tool: ToolId) => void;
  setDraft: (draft: Point[]) => void;
  setCursor: (p: Point | null) => void;
  select: (id: Id | null) => void;
  setView: (sheetId: Id, view: View) => void;
  setPendingCalibration: (c: PendingCalibration | null) => void;
  setLoupe: (l: Loupe | null) => void;
  setSheetFilter: (f: SheetTag | 'all') => void;
  /** Pick a symbol and switch to the Symbol tool. */
  pickSymbol: (id: string) => void;
  setSticky: (patch: { room?: string; system?: string }) => void;
  /** Pick what to draw and switch to the Markup tool. */
  pickMarkupKind: (kind: MarkupKind) => void;
  setMarkupDefaults: (patch: Partial<MarkupDefaults>) => void;
  setTextEdit: (t: TextEdit | null) => void;
  /** Pick a cable type and switch to the Cable tool. */
  pickCableType: (id: Id) => void;
  /** The Takeoff (reports, legend, CSV) window. */
  takeoffOpen: boolean;
  /** The keyboard shortcut cheat sheet (press ?). */
  shortcutsOpen: boolean;
  setShortcutsOpen: (open: boolean) => void;
  /** Sheet list folded to a thin rail (starts folded on narrow screens). */
  sheetsCollapsed: boolean;
  setSheetsCollapsed: (collapsed: boolean) => void;
  /** Right-hand panel (tools, properties, totals) folded to a thin rail. */
  panelCollapsed: boolean;
  setPanelCollapsed: (collapsed: boolean) => void;
  setTakeoffOpen: (open: boolean) => void;
  requestFit: () => void;
  reset: () => void;
}

const initial = {
  activeSheetId: null,
  tool: 'select' as ToolId,
  draft: [],
  cursor: null,
  selectedId: null,
  views: {},
  pendingCalibration: null,
  loupe: null,
  sheetFilter: 'all' as SheetTag | 'all',
  activeSymbolId: null as string | null,
  stickyRoom: '',
  stickySystem: '',
  fitRequest: 0,
  markupKind: 'cloud' as MarkupKind,
  markupDefaults: {
    color: '#e03131',
    highlightColor: '#fcc419',
    width: 1.5,
    fontSize: 12,
  } as MarkupDefaults,
  textEdit: null as TextEdit | null,
  activeCableTypeId: null as Id | null,
  takeoffOpen: false,
  shortcutsOpen: false,
  sheetsCollapsed:
    typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 900px)').matches,
  panelCollapsed: false,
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
  setLoupe: (loupe) => set({ loupe }),
  setSheetFilter: (sheetFilter) => set({ sheetFilter }),
  pickSymbol: (activeSymbolId) => set({ activeSymbolId, tool: 'symbol', draft: [] }),
  setSticky: ({ room, system }) =>
    set((s) => ({ stickyRoom: room ?? s.stickyRoom, stickySystem: system ?? s.stickySystem })),
  pickMarkupKind: (markupKind) => set({ markupKind, tool: 'markup', draft: [] }),
  setMarkupDefaults: (patch) => set((s) => ({ markupDefaults: { ...s.markupDefaults, ...patch } })),
  setTextEdit: (textEdit) => set({ textEdit }),
  pickCableType: (activeCableTypeId) => set({ activeCableTypeId, tool: 'cable', draft: [] }),
  setTakeoffOpen: (takeoffOpen) => set({ takeoffOpen }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
  setSheetsCollapsed: (sheetsCollapsed) => set({ sheetsCollapsed }),
  setPanelCollapsed: (panelCollapsed) => set({ panelCollapsed }),
  requestFit: () => set((s) => ({ fitRequest: s.fitRequest + 1 })),
  reset: () =>
    set((s) => ({
      ...initial,
      sheetsCollapsed: s.sheetsCollapsed,
      panelCollapsed: s.panelCollapsed,
    })),
}));
