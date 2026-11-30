/**
 * Project data: what gets saved. Every change goes through an action here so
 * undo/redo (M2) and autosave (M3) can hook in at one place.
 */

import { create } from 'zustand';
import {
  createProject,
  createSheets,
  projectNameFromFile,
  type PageSize,
} from '../model/factories';
import type { Id, Measurement, PdfDocumentRef, Project, SheetScale } from '../model/types';

interface ProjectState {
  project: Project | null;
  /** Start a new project from a freshly opened PDF. */
  newProjectFromPdf: (doc: PdfDocumentRef, pageSizes: PageSize[]) => Project;
  setSheetScale: (sheetIds: Id[], scale: SheetScale | null) => void;
  renameSheet: (sheetId: Id, name: string) => void;
  addMeasurement: (m: Measurement) => void;
  removeMeasurement: (id: Id) => void;
}

function touch(p: Project): Project {
  return { ...p, updatedAt: new Date().toISOString() };
}

export const useProjectStore = create<ProjectState>((set, get) => {
  /** Apply an immutable update to the current project (no-op without one). */
  const update = (fn: (p: Project) => Project) => {
    const p = get().project;
    if (p) set({ project: touch(fn(p)) });
  };

  return {
    project: null,

    newProjectFromPdf: (doc, pageSizes) => {
      const project = createProject(projectNameFromFile(doc.fileName));
      project.documents = [doc];
      project.sheets = createSheets(doc, pageSizes);
      set({ project });
      return project;
    },

    setSheetScale: (sheetIds, scale) =>
      update((p) => ({
        ...p,
        sheets: p.sheets.map((s) => (sheetIds.includes(s.id) ? { ...s, scale } : s)),
      })),

    renameSheet: (sheetId, name) =>
      update((p) => ({
        ...p,
        sheets: p.sheets.map((s) => (s.id === sheetId ? { ...s, name } : s)),
      })),

    addMeasurement: (m) => update((p) => ({ ...p, measurements: [...p.measurements, m] })),

    removeMeasurement: (id) =>
      update((p) => ({ ...p, measurements: p.measurements.filter((m) => m.id !== id) })),
  };
});
