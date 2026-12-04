/**
 * Opening, saving, importing and exporting projects. Ties together the stores,
 * PDF.js and local storage. Files never leave this device.
 */

import { newId } from '../model/factories';
import type { Project } from '../model/types';
import {
  deleteProjectRecord,
  listProjects,
  loadPdfBytes,
  loadProjectRecord,
  requestPersistentStorage,
  savePdf,
  type SavedUi,
} from '../persistence/db';
import { flushSave, useSaveStatus } from '../persistence/autosave';
import { markExported } from '../persistence/backupReminder';
import {
  decodePlanbid,
  encodePlanbid,
  looksLikeZip,
  projectFileName,
} from '../persistence/planbidFile';
import {
  closeAllDocuments,
  getPageSizes,
  loadPdf,
  registerDocument,
  sha256Hex,
} from '../pdf/pdfjs';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { recognizeSheets } from './sheetRecognition';

/** Original PDF bytes by document id, for saving and export. */
const documentBytes = new Map<string, Uint8Array>();

export { listProjects };

/** The original bytes of an open document (for PDF export). */
export function getDocumentBytes(id: string): Uint8Array | undefined {
  return documentBytes.get(id);
}

/** Open any supported file: a PDF starts a new project, a .planbid restores one. */
export async function openFile(file: File): Promise<void> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (/\.planbid$/i.test(file.name) || looksLikeZip(bytes)) return importPlanbid(bytes);
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
    throw new UserError(`"${file.name}" isn’t a PDF or a .planbid file.`);
  }
  return newProjectFromPdf(file.name, bytes);
}

/**
 * The sample plan: a fictional house drawn for PlanBid (public/sample/), so anyone
 * can try the tools without a plan set of their own. Opened by the start screen's
 * "Open a sample plan" button and by app.planbid.io/?sample (the website links there).
 */
export const SAMPLE_FILE_NAME = 'Marigold Residence (sample).pdf';
const SAMPLE_URL = `${import.meta.env.BASE_URL}sample/marigold-residence-sample.pdf`;

/** Open the sample plan: the copy saved in this browser if there is one, else a fresh project. */
export async function openSample(): Promise<void> {
  const saved = (await listProjects().catch(() => [])).find((p) =>
    p.fileNames.includes(SAMPLE_FILE_NAME),
  );
  if (saved) return openSavedProject(saved.id);
  const res = await fetch(SAMPLE_URL);
  if (!res.ok) throw new UserError('Couldn’t load the sample plan. Check your connection.');
  const bytes = new Uint8Array(await res.arrayBuffer());
  return newProjectFromPdf(SAMPLE_FILE_NAME, bytes);
}

/** An error whose message is fine to show the user as-is. */
export class UserError extends Error {}

/** The underlying reason, shown in brackets so a user can report it. */
function errorText(err: unknown): string {
  const text = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  return text.length > 300 ? `${text.slice(0, 300)}…` : text;
}

async function newProjectFromPdf(fileName: string, bytes: Uint8Array): Promise<void> {
  let pdf;
  try {
    pdf = await loadPdf(bytes);
  } catch (err) {
    throw new UserError(
      `Couldn’t open "${fileName}". Is it a valid, unlocked PDF? (${errorText(err)})`,
    );
  }
  const [sha256, pageSizes] = await Promise.all([sha256Hex(bytes), getPageSizes(pdf)]);
  await savePdf(sha256, bytes);

  await closeProject();
  const doc = { id: newId(), fileName, sha256, pageCount: pdf.numPages };
  registerDocument(doc.id, pdf);
  documentBytes.set(doc.id, bytes);

  const project = useProjectStore.getState().newProjectFromPdf(doc, pageSizes);
  useUiStore.getState().setActiveSheet(project.sheets[0]?.id ?? null);
  await flushSave();
  void requestPersistentStorage();
  recognizeSheets();
}

/** Open a project saved in this browser. */
export async function openSavedProject(id: string): Promise<void> {
  const record = await loadProjectRecord(id);
  if (!record) throw new UserError('That project is no longer in this browser.');
  const bytes = new Map<string, Uint8Array>();
  for (const doc of record.project.documents) {
    const b = await loadPdfBytes(doc.sha256);
    if (!b) {
      throw new UserError(
        `The PDF "${doc.fileName}" is missing from this browser’s storage. Open the project’s .planbid file instead.`,
      );
    }
    bytes.set(doc.id, b);
  }
  await showProject(record.project, bytes, record.ui);
}

async function importPlanbid(data: Uint8Array): Promise<void> {
  const { project, documents } = decodePlanbid(data);
  // Check the PDFs are the ones the project was made with.
  for (const doc of project.documents) {
    const bytes = documents.get(doc.id)!;
    if ((await sha256Hex(bytes)) !== doc.sha256) {
      throw new UserError(`The PDF "${doc.fileName}" in this file is damaged.`);
    }
    await savePdf(doc.sha256, bytes);
  }
  // Importing a project that's already here opens it as a copy rather than overwriting.
  const existing = await loadProjectRecord(project.id);
  const imported: Project = existing
    ? { ...project, id: newId(), name: `${project.name} (imported)` }
    : project;
  await showProject(imported, documents, null);
  await flushSave();
  void requestPersistentStorage();
}

async function showProject(
  project: Project,
  bytes: Map<string, Uint8Array>,
  ui: SavedUi | null,
): Promise<void> {
  // Load every PDF before touching the current project, so a failure leaves it open.
  const loaded = [];
  for (const doc of project.documents) {
    try {
      loaded.push({ doc, pdf: await loadPdf(bytes.get(doc.id)!) });
    } catch (err) {
      throw new UserError(
        `Couldn’t read the PDF "${doc.fileName}" in this project. (${errorText(err)})`,
      );
    }
  }
  await closeProject();
  for (const { doc, pdf } of loaded) {
    registerDocument(doc.id, pdf);
    documentBytes.set(doc.id, bytes.get(doc.id)!);
  }
  useProjectStore.getState().loadProject(project);
  const sheetIds = new Set(project.sheets.map((s) => s.id));
  const active =
    ui?.activeSheetId && sheetIds.has(ui.activeSheetId) ? ui.activeSheetId : project.sheets[0]?.id;
  const uiStore = useUiStore.getState();
  uiStore.setActiveSheet(active ?? null);
  for (const [sheetId, view] of Object.entries(ui?.views ?? {})) {
    if (sheetIds.has(sheetId)) uiStore.setView(sheetId, view);
  }
  useSaveStatus.setState({ state: 'saved', savedAt: new Date(), error: null });
  recognizeSheets();
}

/** Save and close the open project, returning to the start screen. */
export async function closeProject(): Promise<void> {
  if (useProjectStore.getState().project) await flushSave();
  useProjectStore.getState().closeProject();
  useUiStore.getState().reset();
  closeAllDocuments();
  documentBytes.clear();
  useSaveStatus.setState({ state: 'idle', savedAt: null, error: null });
}

export async function deleteSavedProject(id: string): Promise<void> {
  if (useProjectStore.getState().project?.id === id) await closeProject();
  await deleteProjectRecord(id);
}

/** Download the open project as a .planbid file. */
export function exportProject(): void {
  const project = useProjectStore.getState().project;
  if (!project) return;
  const data = encodePlanbid(project, documentBytes);
  const blob = new Blob([data as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = projectFileName(project.name);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  markExported(project.id);
}
