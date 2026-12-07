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
  createSchematicSheet,
  createSheets,
  projectNameFromFile,
  type PageSize,
} from '../model/factories';
import type {
  CableRun,
  CableType,
  Connection,
  Device,
  Id,
  Markup,
  Measurement,
  PdfDocumentRef,
  Project,
  ProjectSettings,
  SchematicBlock,
  SchematicFrame,
  Sheet,
  SheetScale,
} from '../model/types';
import { isSchematic, nextSchematicName, reconcileSchematic } from '../model/schematic';
import { translateItems, type Items } from '../model/selection';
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
  /** Box, line and text size on a schematic page (1 = normal). */
  setSchematicScale: (sheetId: Id, scale: number) => void;
  /** Add a blank schematic page after the last one (at the end of the list). Returns it. */
  addSchematicSheet: () => Sheet | null;
  /** Delete a schematic page with its boxes and markups (plan pages can't be deleted). */
  removeSchematicSheet: (sheetId: Id) => void;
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
  addCableRun: (r: CableRun) => void;
  /** Edit run fields (type, quantity, slack…). One undo step per call. */
  updateCableRun: (id: Id, patch: Partial<Omit<CableRun, 'id'>>, live?: boolean) => void;
  /** Move one corner of a run. `live` skips the undo snapshot (use after `checkpoint`). */
  moveCableRunPoint: (id: Id, index: number, p: Point, live?: boolean) => void;
  removeCableRun: (id: Id) => void;
  /** Edit a connection (type, label, notes, offset). `live` skips the undo snapshot. */
  updateConnection: (id: Id, patch: Partial<Omit<Connection, 'id'>>, live?: boolean) => void;
  addCableType: (t: CableType) => void;
  updateCableType: (id: Id, patch: Partial<Omit<CableType, 'id'>>) => void;
  /** Remove a cable type. Refused (returns false) while runs or connections still use it. */
  removeCableType: (id: Id) => boolean;
  updateSettings: (patch: Partial<ProjectSettings>) => void;
  /** Add pasted or duplicated things. One undo step. */
  addItems: (items: Items) => void;
  /** Delete everything with these ids (devices, markups, runs, measurements). One undo step. */
  removeItems: (ids: readonly Id[]) => void;
  /**
   * Put `originals` (as they were when a group drag began) at (dx, dy) from there.
   * Runs attached to a moved device follow it. `live` skips the undo snapshot.
   */
  moveItems: (originals: Items, dx: number, dy: number, live?: boolean) => void;
  /**
   * Put devices in a room or rack (`name`; null takes them out), and add any
   * new boxes and frame with them: one undo step (`live`: part of a drag).
   */
  putInFrame: (
    o: {
      deviceIds: readonly Id[];
      kind: SchematicFrame['kind'];
      name: string | null;
      addBlocks?: readonly SchematicBlock[];
      addFrame?: SchematicFrame;
    },
    live?: boolean,
  ) => void;
  /** Rename a frame, and the room or rack on every device and frame that had its old name. */
  renameFrame: (frameId: Id, name: string) => void;
  /** Move schematic boxes to new centers, all in one undo step (Tidy up). */
  placeBlocks: (centers: ReadonlyMap<Id, Point>) => void;

  /** Record an undo snapshot now (start of a drag). */
  checkpoint: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
}

/** A run with whichever end is attached to `deviceId` moved to `pt`. */
function followDevice(r: CableRun, deviceId: Id, pt: Point): CableRun {
  if (r.fromDeviceId !== deviceId && r.toDeviceId !== deviceId) return r;
  const points = r.points.map((q) => ({ ...q }));
  if (r.fromDeviceId === deviceId) points[0] = { x: pt.x, y: pt.y };
  if (r.toDeviceId === deviceId) points[points.length - 1] = { x: pt.x, y: pt.y };
  return { ...r, points };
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

    setSchematicScale: (sheetId, scale) =>
      update((p) => ({
        ...p,
        sheets: p.sheets.map((s) =>
          s.id === sheetId && s.kind === 'schematic'
            ? scale === 1
              ? { ...s, schematicScale: undefined }
              : { ...s, schematicScale: scale }
            : s,
        ),
      })),

    addSchematicSheet: () => {
      const p = get().project;
      if (!p) return null;
      const sheet = createSchematicSheet(nextSchematicName(p.sheets));
      update((q) => ({ ...q, sheets: [...q.sheets, sheet] }));
      return sheet;
    },

    removeSchematicSheet: (sheetId) =>
      update((p) => {
        if (!isSchematic(p.sheets.find((s) => s.id === sheetId))) return p;
        return reconcileSchematic({
          ...p,
          sheets: p.sheets.filter((s) => s.id !== sheetId),
          markups: p.markups.filter((m) => m.sheetId !== sheetId),
          schematicFrames: p.schematicFrames.filter((f) => f.sheetId !== sheetId),
        });
      }),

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
          // Runs attached to the device follow it.
          cableRuns: p.cableRuns.some((r) => r.fromDeviceId === id || r.toDeviceId === id)
            ? p.cableRuns.map((r) => followDevice(r, id, pt))
            : p.cableRuns,
        }),
        { history: !live },
      ),

    removeDevice: (id) =>
      update((p) =>
        p.devices.some((d) => d.id === id)
          ? reconcileSchematic({
              ...p,
              devices: p.devices.filter((d) => d.id !== id),
              // Runs stay where they are, just no longer attached.
              cableRuns: p.cableRuns.map((r) =>
                r.fromDeviceId === id || r.toDeviceId === id
                  ? {
                      ...r,
                      fromDeviceId: r.fromDeviceId === id ? null : r.fromDeviceId,
                      toDeviceId: r.toDeviceId === id ? null : r.toDeviceId,
                    }
                  : r,
              ),
            })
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

    addCableRun: (r) => update((p) => ({ ...p, cableRuns: [...p.cableRuns, r] })),

    updateCableRun: (id, patch, live = false) =>
      update(
        (p) => {
          const r = p.cableRuns.find((x) => x.id === id);
          if (!r) return p;
          const changed = (Object.keys(patch) as (keyof typeof patch)[]).some(
            (k) => patch[k] !== r[k],
          );
          return changed
            ? { ...p, cableRuns: p.cableRuns.map((x) => (x.id === id ? { ...x, ...patch } : x)) }
            : p;
        },
        { history: !live },
      ),

    moveCableRunPoint: (id, index, pt, live = false) =>
      update(
        (p) => ({
          ...p,
          cableRuns: p.cableRuns.map((r) =>
            r.id === id
              ? { ...r, points: r.points.map((q, i) => (i === index ? { x: pt.x, y: pt.y } : q)) }
              : r,
          ),
        }),
        { history: !live },
      ),

    removeCableRun: (id) =>
      update((p) =>
        p.cableRuns.some((r) => r.id === id)
          ? { ...p, cableRuns: p.cableRuns.filter((r) => r.id !== id) }
          : p,
      ),

    updateConnection: (id, patch, live = false) =>
      update(
        (p) => {
          const c = p.connections.find((x) => x.id === id);
          if (!c) return p;
          const changed = (Object.keys(patch) as (keyof typeof patch)[]).some(
            (k) => patch[k] !== c[k],
          );
          return changed
            ? {
                ...p,
                connections: p.connections.map((x) => (x.id === id ? { ...x, ...patch } : x)),
              }
            : p;
        },
        { history: !live },
      ),

    addCableType: (t) => update((p) => ({ ...p, cableTypes: [...p.cableTypes, t] })),

    updateCableType: (id, patch) =>
      update((p) => ({
        ...p,
        cableTypes: p.cableTypes.map((t) => (t.id === id ? { ...t, ...patch } : t)),
      })),

    removeCableType: (id) => {
      const p = get().project;
      if (
        !p ||
        p.cableRuns.some((r) => r.cableTypeId === id) ||
        p.connections.some((c) => c.cableTypeId === id)
      ) {
        return false;
      }
      update((q) => ({ ...q, cableTypes: q.cableTypes.filter((t) => t.id !== id) }));
      return true;
    },

    updateSettings: (patch) => update((p) => ({ ...p, settings: { ...p.settings, ...patch } })),

    addItems: (items) =>
      update((p) => ({
        ...p,
        devices: [...p.devices, ...items.devices],
        markups: [...p.markups, ...items.markups],
        cableRuns: [...p.cableRuns, ...items.cableRuns],
        measurements: [...p.measurements, ...items.measurements],
        schematicBlocks: [...p.schematicBlocks, ...items.blocks],
        connections: [...p.connections, ...items.connections],
        schematicFrames: [...p.schematicFrames, ...items.frames],
      })),

    removeItems: (ids) =>
      update((p) => {
        const gone = new Set(ids);
        const has = (x: { id: Id }) => gone.has(x.id);
        const lists = [
          p.devices,
          p.markups,
          p.cableRuns,
          p.measurements,
          p.schematicBlocks,
          p.connections,
          p.schematicFrames,
        ];
        if (!lists.some((l: readonly { id: Id }[]) => l.some(has))) return p;
        const keep = <T extends { id: Id }>(l: T[]) => l.filter((x) => !gone.has(x.id));
        // Removing a device's last box deletes head-end gear (reconcileSchematic).
        return reconcileSchematic({
          ...p,
          schematicBlocks: keep(p.schematicBlocks),
          connections: keep(p.connections),
          schematicFrames: keep(p.schematicFrames),
          devices: keep(p.devices),
          markups: keep(p.markups),
          measurements: keep(p.measurements),
          // Runs left behind stay where they are, just no longer attached.
          cableRuns: keep(p.cableRuns).map((r) =>
            (r.fromDeviceId && gone.has(r.fromDeviceId)) || (r.toDeviceId && gone.has(r.toDeviceId))
              ? {
                  ...r,
                  fromDeviceId: r.fromDeviceId && gone.has(r.fromDeviceId) ? null : r.fromDeviceId,
                  toDeviceId: r.toDeviceId && gone.has(r.toDeviceId) ? null : r.toDeviceId,
                }
              : r,
          ),
        });
      }),

    moveItems: (originals, dx, dy, live = false) =>
      update(
        (p) => {
          const moved = translateItems(originals, dx, dy, p.devices);
          const byId = <T extends { id: Id }>(l: T[]) => new Map(l.map((x) => [x.id, x]));
          const devices = byId(moved.devices);
          const markups = byId(moved.markups);
          const runs = byId(moved.cableRuns);
          const measurements = byId(moved.measurements);
          const blocks = byId(moved.blocks);
          const frames = byId(moved.frames);
          return {
            ...p,
            schematicFrames: frames.size
              ? p.schematicFrames.map((f) => frames.get(f.id) ?? f)
              : p.schematicFrames,
            schematicBlocks: blocks.size
              ? p.schematicBlocks.map((b) => blocks.get(b.id) ?? b)
              : p.schematicBlocks,
            devices: p.devices.map((d) => devices.get(d.id) ?? d),
            markups: p.markups.map((m) => markups.get(m.id) ?? m),
            measurements: p.measurements.map((m) => measurements.get(m.id) ?? m),
            // Runs that aren't in the group but are attached to a moved device follow it.
            cableRuns: p.cableRuns.map((r) => {
              const mine = runs.get(r.id);
              if (mine) return mine;
              let out = r;
              for (const id of [r.fromDeviceId, r.toDeviceId]) {
                const d = id ? devices.get(id) : undefined;
                if (d) out = followDevice(out, d.id, d.position);
              }
              return out;
            }),
          };
        },
        { history: !live },
      ),

    placeBlocks: (centers) =>
      update((p) =>
        centers.size
          ? {
              ...p,
              schematicBlocks: p.schematicBlocks.map((b) => {
                const c = centers.get(b.id);
                return c ? { ...b, position: { x: c.x, y: c.y } } : b;
              }),
            }
          : p,
      ),

    putInFrame: ({ deviceIds, kind, name, addBlocks = [], addFrame }, live = false) =>
      update(
        (p) => {
          const ids = new Set(deviceIds);
          const value = name?.trim() || null;
          return {
            ...p,
            devices: p.devices.map((d) => (ids.has(d.id) ? { ...d, [kind]: value } : d)),
            schematicBlocks: addBlocks.length
              ? [...p.schematicBlocks, ...addBlocks]
              : p.schematicBlocks,
            schematicFrames: addFrame ? [...p.schematicFrames, addFrame] : p.schematicFrames,
          };
        },
        { history: !live },
      ),

    renameFrame: (frameId, name) =>
      update((p) => {
        const f = p.schematicFrames.find((x) => x.id === frameId);
        const to = name.trim();
        if (!f || !to || to === f.name) return p;
        const was = f.name.trim().toLowerCase();
        const had = (v: string | null | undefined) => !!v && v.trim().toLowerCase() === was;
        return {
          ...p,
          devices: p.devices.map((d) => (had(d[f.kind]) ? { ...d, [f.kind]: to } : d)),
          // Renamed onto a frame that already has that name on its page: they merge into one.
          schematicFrames: (() => {
            const seen = new Set<string>();
            return p.schematicFrames
              .map((x) => (x.kind === f.kind && had(x.name) ? { ...x, name: to } : x))
              .filter((x) => {
                const key = `${x.sheetId}:${x.kind}:${x.name.trim().toLowerCase()}`;
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
              });
          })(),
        };
      }),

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
