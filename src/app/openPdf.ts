import { newId } from '../model/factories';
import {
  closeAllDocuments,
  getPageSizes,
  loadPdf,
  registerDocument,
  sha256Hex,
} from '../pdf/pdfjs';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';

/** Original PDF bytes by document id, kept for saving projects (M3) and PDF export (M8). */
export const documentBytes = new Map<string, Uint8Array>();

/** Open a PDF file as a new project. The file never leaves this device. */
export async function openPdfFile(file: File): Promise<void> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdf = await loadPdf(bytes);
  const [sha256, pageSizes] = await Promise.all([sha256Hex(bytes), getPageSizes(pdf)]);

  closeAllDocuments();
  documentBytes.clear();
  const doc = { id: newId(), fileName: file.name, sha256, pageCount: pdf.numPages };
  registerDocument(doc.id, pdf);
  documentBytes.set(doc.id, bytes);

  useUiStore.getState().reset();
  const project = useProjectStore.getState().newProjectFromPdf(doc, pageSizes);
  useUiStore.getState().setActiveSheet(project.sheets[0]?.id ?? null);
}
