/**
 * Local project storage in the browser's IndexedDB. Nothing here leaves the device.
 *
 *   projects  { id, project, ui, savedAt }   one record per project
 *   pdfs      { sha256, bytes }              original PDFs, shared between projects
 *
 * PDFs are keyed by content hash, so opening the same plan set in two projects
 * stores it once. A PDF is deleted when no project references it any more.
 */

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { View } from '../core/viewport';
import { migrateProject } from '../model/migrations';
import type { Id, Project } from '../model/types';

/** Per-project view state worth restoring (which sheet, where you were zoomed). */
export interface SavedUi {
  activeSheetId: Id | null;
  views: Record<Id, View>;
}

export interface ProjectRecord {
  id: Id;
  project: Project;
  ui: SavedUi;
  savedAt: string;
}

export interface ProjectSummary {
  id: Id;
  name: string;
  updatedAt: string;
  sheetCount: number;
  measurementCount: number;
  deviceCount: number;
  fileNames: string[];
}

interface PlanBidDB extends DBSchema {
  projects: { key: string; value: ProjectRecord };
  pdfs: { key: string; value: { sha256: string; bytes: Blob } };
}

let dbPromise: Promise<IDBPDatabase<PlanBidDB>> | null = null;

function db() {
  dbPromise ??= openDB<PlanBidDB>('planbid', 1, {
    upgrade(d) {
      d.createObjectStore('projects', { keyPath: 'id' });
      d.createObjectStore('pdfs', { keyPath: 'sha256' });
    },
  });
  return dbPromise;
}

export async function saveProjectRecord(record: ProjectRecord): Promise<void> {
  await (await db()).put('projects', record);
}

export async function loadProjectRecord(id: Id): Promise<ProjectRecord | undefined> {
  const r = await (await db()).get('projects', id);
  return r && { ...r, project: migrateProject(r.project) };
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const all = await (await db()).getAll('projects');
  return all
    .map((r) => ({
      id: r.id,
      name: r.project.name,
      updatedAt: r.project.updatedAt,
      sheetCount: r.project.sheets.length,
      measurementCount: r.project.measurements?.length ?? 0,
      deviceCount: (r.project.devices ?? []).reduce((n, d) => n + (d.quantity ?? 1), 0),
      fileNames: r.project.documents.map((d) => d.fileName),
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function savePdf(sha256: string, bytes: Uint8Array): Promise<void> {
  const d = await db();
  if (await d.getKey('pdfs', sha256)) return; // already stored
  await d.put('pdfs', {
    sha256,
    bytes: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
  });
}

export async function loadPdfBytes(sha256: string): Promise<Uint8Array | undefined> {
  const r = await (await db()).get('pdfs', sha256);
  return r ? new Uint8Array(await r.bytes.arrayBuffer()) : undefined;
}

/** Delete a project, and any PDFs no other project uses. */
export async function deleteProjectRecord(id: Id): Promise<void> {
  const d = await db();
  const tx = d.transaction(['projects', 'pdfs'], 'readwrite');
  const projects = tx.objectStore('projects');
  const victim = await projects.get(id);
  await projects.delete(id);
  if (victim) {
    const others = await projects.getAll();
    const stillUsed = new Set(others.flatMap((r) => r.project.documents.map((doc) => doc.sha256)));
    for (const doc of victim.project.documents) {
      if (!stillUsed.has(doc.sha256)) await tx.objectStore('pdfs').delete(doc.sha256);
    }
  }
  await tx.done;
}

/**
 * Ask the browser not to clear our storage when space runs low. Safari and
 * Chrome may still say no; exporting .planbid files is the real backup.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (await navigator.storage?.persisted?.()) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
