/**
 * Project data: what gets saved. Every change goes through an action here, so
 * undo/redo and (M3) autosave hook in at one place.
 *
 * Undo model: each action records a snapshot first. Continuous edits (dragging
 * a point) call `checkpoint()` once at the start and then use the `live`
 * variants, so a whole drag is a single undo step.
 */

import { create } from 'zustand';
import type { Point } from '../core/geometry';
import type { SheetInfo } from '../core/sheetInfo';
import {
  createProject,
  createSheets,
  projectNameFromFile,
  type PageSize,
} from '../model/factories';
import type {
  Device,
  Id,
  Markup,
  Measurement,
  PdfDocumentRef,
  Project,
  SheetScale,
} from '../model/types';
import { emptyHistory, record, redo, undo, type History } from './history';

interface ProjectState {
  project: Project | null;
  history: History<Project>;

  /** Start a new project from a freshly opened PDF (clears undo history). */
  newProjectFromPdf: (doc: PdfDocumentRef, pageSizes: PageSize[]) => Project;
  /** Replace the open project with a saved one (clears undo history). */
  loadProject: (project: Project) => void;
  /** Close the open project (back to the start screen). */
  closeProject: () => void;
  renameProject: (name: string) => void;
  setSheetScale: (sheetIds: Id[], scale: SheetScale | null) => void;
  renameSheet: (sheetId: Id, name: string) => void;
  /** Store sheet-recognition results (not an undo step: it's automatic, not an edit). */
  applySheetInfo: (sheetId: Id, info: SheetInfo) => void;
  addMeasurement: (m: Measurement) => void;
  removeMeasurement: (id: Id) => void;
  addDevice: (d: Device) => void;
  /** Edit device fields (tag, room, system, rotation…). One undo step per call. */
  updateDevice: (id: Id, patch: Partial<Omit<Device, 'id'>>) => void;
  /** Move a device. `live` skips the undo snapshot (use after `checkpoint`). */
  moveDevice: (id: Id, p: Point, live?: boolean) => void;
  removeDevice: (id: Id) => void;
  /** Move one vertex. `live` skips the undo snapshot (use after `checkpoint`). */
  moveMeasurementPoint: (id: Id, index: number, p: Point, live?: boolean) => void;
  addMarkup: (m: Markup) => void;
  /**
   * Change a markup: `fn` gets the current markup and returns the new one.
   * `live` skips the undo snapshot (use after `checkpoint`, e.g. while dragging).
   */
  editMarkup: (id: Id, fn: (m: Markup) => Markup, live?: boolean) => void;
  removeMarkup: (id: Id) => void;

  /** Record an undo snapshot now (start of a drag). */
  checkpoint: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
}

function touch(p: Project): Project {
  return { ...p, updatedAt: new Date().toISOString() };
}

export const useProjectStore = create<ProjectState>((set, get) => {
  /** Apply an immutable update to the current project (no-op without one). */
  const update = (fn: (p: Project) => Project, opts: { history?: boolean } = {}) => {
    const { project, history } = get();
    if (!project) return;
    const next = fn(project);
    if (next === project) return;
    set({
      project: touch(next),
      history: opts.history === false ? history : record(history, project),
    });
  };

  return {
    project: null,
    history: emptyHistory(),

    newProjectFromPdf: (doc, pageSizes) => {
      const project = createProject(projectNameFromFile(doc.fileName));
      project.documents = [doc];
      project.sheets = createSheets(doc, pageSizes);
      set({ project, history: emptyHistory() });
      return project;
    },

    loadProject: (project) => set({ project, history: emptyHistory() }),

    closeProject: () => set({ project: null, history: emptyHistory() }),

    renameProject: (name) => {
      const trimmed = name.trim();
      update((p) => (trimmed && trimmed !== p.name ? { ...p, name: trimmed } : p));
    },

    setSheetScale: (sheetIds, scale) =>
      update((p) => ({
        ...p,
        sheets: p.sheets.map((s) => (sheetIds.includes(s.id) ? { ...s, scale } : s)),
      })),

    renameSheet: (sheetId, name) => {
      const trimmed = name.trim();
      update((p) => ({
        ...p,
        sheets: p.sheets.map((s) =>
          s.id === sheetId && trimmed && trimmed !== s.name
            ? { ...s, name: trimmed, autoNamed: false }
            : s,
        ),
      }));
    },

    applySheetInfo: (sheetId, info) =>
      update(
        (p) => ({
          ...p,
          sheets: p.sheets.map((s) =>
            s.id === sheetId
              ? {
                  ...s,
                  number: info.number,
                  title: info.title,
                  tags: info.tags,
                  analyzed: true,
                  name: s.autoNamed && info.number ? info.number : s.name,
                }
              : s,
          ),
        }),
        { history: false },
      ),

    addMeasurement: (m) => update((p) => ({ ...p, measurements: [...p.measurements, m] })),

    removeMeasurement: (id) =>
      update((p) =>
        p.measurements.some((m) => m.id === id)
          ? { ...p, measurements: p.measurements.filter((m) => m.id !== id) }
          : p,
      ),

    addDevice: (d) => update((p) => ({ ...p, devices: [...p.devices, d] })),

    updateDevice: (id, patch) =>
      update((p) => {
        const d = p.devices.find((x) => x.id === id);
        if (!d) return p;
        const changed = (Object.keys(patch) as (keyof typeof patch)[]).some(
          (k) => patch[k] !== d[k],
        );
        return changed
          ? { ...p, devices: p.devices.map((x) => (x.id === id ? { ...x, ...patch } : x)) }
          : p;
      }),

    moveDevice: (id, pt, live = false) =>
      update(
        (p) => ({
          ...p,
          devices: p.devices.map((d) =>
            d.id === id ? { ...d, position: { x: pt.x, y: pt.y } } : d,
          ),
        }),
        { history: !live },
      ),

    removeDevice: (id) =>
      update((p) =>
        p.devices.some((d) => d.id === id)
          ? { ...p, devices: p.devices.filter((d) => d.id !== id) }
          : p,
      ),

    moveMeasurementPoint: (id, index, pt, live = false) =>
      update(
        (p) => ({
          ...p,
          measurements: p.measurements.map((m) =>
            m.id === id
              ? { ...m, points: m.points.map((q, i) => (i === index ? { x: pt.x, y: pt.y } : q)) }
              : m,
          ),
        }),
        { history: !live },
      ),

    addMarkup: (m) => update((p) => ({ ...p, markups: [...p.markups, m] })),

    editMarkup: (id, fn, live = false) =>
      update(
        (p) => {
          const i = p.markups.findIndex((m) => m.id === id);
          if (i < 0) return p;
          const next = fn(p.markups[i]);
          if (next === p.markups[i]) return p;
          const markups = [...p.markups];
          markups[i] = { ...next, id };
          return { ...p, markups };
        },
        { history: !live },
      ),

    removeMarkup: (id) =>
      update((p) =>
        p.markups.some((m) => m.id === id)
          ? { ...p, markups: p.markups.filter((m) => m.id !== id) }
          : p,
      ),

    checkpoint: () => {
      const { project, history } = get();
      if (project) set({ history: record(history, project) });
    },

    undo: () => {
      const { project, history } = get();
      const r = project && undo(history, project);
      if (r) set({ project: r.present, history: r.history });
    },

    redo: () => {
      const { project, history } = get();
      const r = project && redo(history, project);
      if (r) set({ project: r.present, history: r.history });
    },

    canUndo: () => get().history.past.length > 0,
    canRedo: () => get().history.future.length > 0,
  };
});
