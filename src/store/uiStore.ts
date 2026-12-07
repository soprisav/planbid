/**
 * UI state: temporary, never saved, never undoable (zoom, active tool, the
 * half-drawn measurement, selection).
 */

import type { FrameTarget } from '../model/frames';
import { create } from 'zustand';
import type { Point } from '../core/geometry';
import { DEFAULT_GRID_INCHES, DEFAULT_SCHEMATIC_GRID_INCHES } from '../core/grid';
import type { View } from '../core/viewport';
import { DEFAULT_FILL_OPACITY, HIGHLIGHT_OPACITY } from '../model/markup';
import type { ArrowHeads, Id, LineDash, MarkupKind, SheetTag } from '../model/types';

export type ToolId =
  'select' | 'calibrate' | 'length' | 'polyline' | 'area' | 'symbol' | 'markup' | 'cable';

/** Summary tabs at the bottom of the right-hand panel. */
export type SideTab = 'counts' | 'cables' | 'measure' | 'checks';

/** Tools that place points on the sheet. */
export const DRAWING_TOOLS: readonly ToolId[] = [
  'calibrate',
  'length',
  'polyline',
  'area',
  'markup',
  'cable',
];

/** Tools that need a plan's scale or symbols: not offered on schematic pages. */
export const PLAN_ONLY_TOOLS: readonly ToolId[] = ['calibrate', 'length', 'polyline', 'area'];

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
/** The style the next markup gets; every change in the Markup panel updates it. */
export interface MarkupDefaults {
  color: string;
  highlightColor: string;
  /** Line weight in points on paper. */
  width: number;
  /** Text size in points on paper. */
  fontSize: number;
  /** Box/cloud fill, or null for none. */
  fill: string | null;
  fillOpacity: number;
  opacity: number;
  highlightOpacity: number;
  dash: LineDash;
  heads: ArrowHeads;
  bold: boolean;
  boxed: boolean;
}

/** The text box being typed into: a new text markup, or an existing one being edited. */
export interface TextEdit {
  sheetId: Id;
  position: Point;
  /** null while creating a new one. */
  markupId: Id | null;
  text: string;
  /** Creating a callout: where its arrow points (the box goes at `position`). */
  tip?: Point;
}

interface UiState {
  activeSheetId: Id | null;
  tool: ToolId;
  /** Points placed so far for the tool in progress. */
  draft: Point[];
  /** Live cursor position in sheet space (for the rubber-band preview). */
  cursor: Point | null;
  /** The selected item when exactly one is selected (panels and dots work on it); else null. */
  selectedId: Id | null;
  /** Everything selected (Shift+click adds and removes). Never changed in place. */
  selectedIds: readonly Id[];
  /** Remembered view per sheet, so switching sheets keeps your place. */
  views: Record<Id, View>;
  pendingCalibration: PendingCalibration | null;
  loupe: Loupe | null;
  /** The symbol placed by the Symbol tool. */
  activeSymbolId: string | null;
  /** On a schematic page: the plan device the next click adds a box for (then cleared). */
  placingDeviceId: Id | null;
  /** Ticked plan devices waiting for a click on a schematic page, and the frame they go in. */
  placingBatch: { deviceIds: Id[]; target: FrameTarget } | null;
  setPlacingBatch: (batch: { deviceIds: Id[]; target: FrameTarget } | null) => void;
  /** Connect tool: the box a new connection starts from, once clicked. */
  connectFromId: Id | null;
  setConnectFrom: (id: Id | null) => void;
  /** A short message over the drawing ("Deleted Schematic 2"), with Undo when it can be undone. */
  notice: { text: string; undo: boolean; at: number } | null;
  showNotice: (text: string | null, undo?: boolean) => void;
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
  /** Bumped to unfold the side panel and bring the selection's details into view. */
  detailsRequest: number;
  revealDetails: () => void;

  setActiveSheet: (id: Id | null) => void;
  setTool: (tool: ToolId) => void;
  setDraft: (draft: Point[]) => void;
  setCursor: (p: Point | null) => void;
  /** Select just this one (or nothing). */
  select: (id: Id | null) => void;
  /** Select exactly these. */
  setSelection: (ids: readonly Id[]) => void;
  /** Shift+click: add it to the selection, or take it out. */
  toggleSelected: (id: Id) => void;
  setView: (sheetId: Id, view: View) => void;
  setPendingCalibration: (c: PendingCalibration | null) => void;
  setLoupe: (l: Loupe | null) => void;
  setSheetFilter: (f: SheetTag | 'all') => void;
  /** Pick a symbol and switch to the Symbol tool. */
  pickSymbol: (id: string) => void;
  /** Pick a plan device to add to a schematic page (Symbol tool); null to drop the pick. */
  pickPlacingDevice: (id: Id | null) => void;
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
  /** Which summary tab shows at the bottom of the right-hand panel. */
  sideTab: SideTab;
  setSideTab: (tab: SideTab) => void;
  setTakeoffOpen: (open: boolean) => void;
  requestFit: () => void;
  /** Asks the viewer to center on a point (bumped `n` each time). */
  focusRequest: FocusRequest | null;
  /** Open a sheet, select a device and center the view on it, zoomed in enough to read labels. */
  focusDevice: (sheetId: Id, deviceId: Id, at: Point) => void;
  /** Snap-to-grid for symbols. A preference, kept in this browser across projects. */
  grid: GridSettings;
  setGrid: (patch: Partial<GridSettings>) => void;
  reset: () => void;
}

export interface FocusRequest {
  sheetId: Id;
  at: Point;
  n: number;
}

export interface GridSettings {
  /** New and dragged symbols land on the nearest grid crossing. */
  snap: boolean;
  /** Draw the grid lines while snapping. */
  show: boolean;
  /** Grid size in real inches (12 = 1 ft). */
  inches: number;
  /** Grid size on schematic pages, in inches of paper. */
  paperInches: number;
}

const GRID_KEY = 'planbid.grid';

function loadGrid(): GridSettings {
  const fallback = {
    snap: false,
    show: true,
    inches: DEFAULT_GRID_INCHES,
    paperInches: DEFAULT_SCHEMATIC_GRID_INCHES,
  };
  try {
    const saved = JSON.parse(globalThis.localStorage?.getItem(GRID_KEY) ?? 'null');
    return saved ? { ...fallback, ...saved } : fallback;
  } catch {
    return fallback;
  }
}

const initial = {
  activeSheetId: null,
  tool: 'select' as ToolId,
  draft: [],
  cursor: null,
  selectedId: null,
  selectedIds: [] as readonly Id[],
  views: {},
  pendingCalibration: null,
  loupe: null,
  sheetFilter: 'all' as SheetTag | 'all',
  activeSymbolId: null as string | null,
  placingDeviceId: null as Id | null,
  connectFromId: null as Id | null,
  notice: null as { text: string; undo: boolean; at: number } | null,
  placingBatch: null as { deviceIds: Id[]; target: FrameTarget } | null,
  stickyRoom: '',
  stickySystem: '',
  fitRequest: 0,
  detailsRequest: 0,
  focusRequest: null as FocusRequest | null,
  markupKind: 'cloud' as MarkupKind,
  markupDefaults: {
    color: '#e03131',
    highlightColor: '#fcc419',
    width: 1.5,
    fontSize: 12,
    fill: null,
    fillOpacity: DEFAULT_FILL_OPACITY,
    opacity: 1,
    highlightOpacity: HIGHLIGHT_OPACITY,
    dash: 'solid',
    heads: 'end',
    bold: false,
    boxed: false,
  } as MarkupDefaults,
  textEdit: null as TextEdit | null,
  activeCableTypeId: null as Id | null,
  takeoffOpen: false,
  shortcutsOpen: false,
  sheetsCollapsed:
    typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 900px)').matches,
  panelCollapsed: false,
  sideTab: 'counts' as SideTab,
};

const NONE: readonly Id[] = [];

/** Both selection fields, kept in step. */
function selectionOf(ids: readonly Id[]): Pick<UiState, 'selectedId' | 'selectedIds'> {
  return { selectedIds: ids.length ? ids : NONE, selectedId: ids.length === 1 ? ids[0] : null };
}

export const useUiStore = create<UiState>((set) => ({
  ...initial,
  setActiveSheet: (activeSheetId) =>
    set({
      activeSheetId,
      draft: [],
      selectedId: null,
      selectedIds: NONE,
      placingDeviceId: null,
      // Kept: a line can start on one schematic page and end on another.
      placingBatch: null,
    }),
  setTool: (tool) =>
    set({ tool, draft: [], placingDeviceId: null, connectFromId: null, placingBatch: null }),
  setPlacingBatch: (placingBatch) =>
    set(
      placingBatch
        ? { placingBatch, placingDeviceId: null, tool: 'symbol', draft: [] }
        : { placingBatch },
    ),
  setConnectFrom: (connectFromId) => set({ connectFromId }),
  showNotice: (text, undo = false) => set({ notice: text ? { text, undo, at: Date.now() } : null }),
  setDraft: (draft) => set({ draft }),
  setCursor: (cursor) => set({ cursor }),
  select: (id) => set(selectionOf(id ? [id] : NONE)),
  setSelection: (ids) => set(selectionOf(ids)),
  toggleSelected: (id) =>
    set((s) =>
      selectionOf(
        s.selectedIds.includes(id) ? s.selectedIds.filter((x) => x !== id) : [...s.selectedIds, id],
      ),
    ),
  setView: (sheetId, view) => set((s) => ({ views: { ...s.views, [sheetId]: view } })),
  setPendingCalibration: (pendingCalibration) => set({ pendingCalibration }),
  setLoupe: (loupe) => set({ loupe }),
  setSheetFilter: (sheetFilter) => set({ sheetFilter }),
  pickSymbol: (activeSymbolId) =>
    set({ activeSymbolId, placingDeviceId: null, placingBatch: null, tool: 'symbol', draft: [] }),
  pickPlacingDevice: (placingDeviceId) =>
    set(
      placingDeviceId
        ? { placingDeviceId, placingBatch: null, tool: 'symbol', draft: [] }
        : { placingDeviceId },
    ),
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
  setSideTab: (sideTab) => set({ sideTab }),
  requestFit: () => set((s) => ({ fitRequest: s.fitRequest + 1 })),
  revealDetails: () =>
    set((s) => ({ panelCollapsed: false, detailsRequest: s.detailsRequest + 1 })),
  focusDevice: (sheetId, deviceId, at) =>
    set((s) => ({
      activeSheetId: sheetId,
      tool: 'select',
      draft: [],
      ...selectionOf([deviceId]),
      focusRequest: { sheetId, at, n: (s.focusRequest?.n ?? 0) + 1 },
    })),
  grid: loadGrid(),
  setGrid: (patch) =>
    set((s) => {
      const grid = { ...s.grid, ...patch };
      try {
        globalThis.localStorage?.setItem(GRID_KEY, JSON.stringify(grid));
      } catch {
        // Private browsing can refuse storage; the setting still works for this visit.
      }
      return { grid };
    }),
  reset: () =>
    set((s) => ({
      ...initial,
      sheetsCollapsed: s.sheetsCollapsed,
      panelCollapsed: s.panelCollapsed,
      sideTab: s.sideTab,
    })),
}));
