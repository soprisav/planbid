/**
 * PDF.js setup and the open-document registry.
 *
 * Loaded PDF documents aren't plain data, so they live here (keyed by
 * PdfDocumentRef.id) rather than in the Zustand stores.
 */

// The "legacy" build is the same PDF.js with fallbacks for features that only the
// newest browsers have. The regular build left iPad Safari with a blank page.
// Always import PDF.js from this path, so the app never bundles two copies.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
// Our wrapper around the PDF.js worker, so it gets the same fallbacks (see polyfills.ts).
import workerUrl from './pdf.worker?worker&url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const assetBase = `${import.meta.env.BASE_URL}pdfjs/`;

const documents = new Map<string, PDFDocumentProxy>();

/** Open PDF bytes with PDF.js. The bytes are copied, so the caller keeps the original. */
export async function loadPdf(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  return pdfjs.getDocument({
    data: bytes.slice(), // PDF.js takes ownership of the buffer it is given
    cMapUrl: `${assetBase}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${assetBase}standard_fonts/`,
    wasmUrl: `${assetBase}wasm/`,
    iccUrl: `${assetBase}iccs/`,
    // CAD exports trigger thousands of harmless warnings (e.g. missing layer refs).
    verbosity: pdfjs.VerbosityLevel.ERRORS,
  }).promise;
}

export function registerDocument(id: string, doc: PDFDocumentProxy): void {
  documents.get(id)?.loadingTask.destroy();
  documents.set(id, doc);
}

export function getDocument(id: string): PDFDocumentProxy | undefined {
  return documents.get(id);
}

export function closeAllDocuments(): void {
  for (const doc of documents.values()) doc.loadingTask.destroy();
  documents.clear();
}

export async function getPage(documentId: string, pageIndex: number): Promise<PDFPageProxy> {
  const doc = documents.get(documentId);
  if (!doc) throw new Error(`Document ${documentId} is not loaded`);
  return doc.getPage(pageIndex + 1);
}

/** Sizes (in points, as displayed) of every page in a document. */
export async function getPageSizes(doc: PDFDocumentProxy) {
  const sizes = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const vp = (await doc.getPage(i)).getViewport({ scale: 1 });
    sizes.push({ width: vp.width, height: vp.height });
  }
  return sizes;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function isRenderCancelled(err: unknown): boolean {
  return err instanceof Error && err.name === 'RenderingCancelledException';
}
