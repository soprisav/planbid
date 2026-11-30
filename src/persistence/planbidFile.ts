/**
 * The portable `.planbid` file: a zip containing
 *
 *   manifest.json            { format: "planbid", formatVersion: 1, app, exportedAt }
 *   project.json             the Project (see model/types.ts)
 *   documents/<docId>.pdf    the original PDF bytes for each PdfDocumentRef
 *
 * Plain zip + JSON on purpose: anyone can open it, inspect it, or build tools on it.
 */

import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { migrateProject, ProjectFormatError } from '../model/migrations';
import type { Project } from '../model/types';

export const FILE_EXTENSION = '.planbid';
const FORMAT = 'planbid';
const FORMAT_VERSION = 1;

export interface PlanbidContents {
  project: Project;
  /** PDF bytes by PdfDocumentRef.id */
  documents: Map<string, Uint8Array>;
}

export function encodePlanbid(project: Project, documents: Map<string, Uint8Array>): Uint8Array {
  const files: Zippable = {
    'manifest.json': strToU8(
      JSON.stringify(
        {
          format: FORMAT,
          formatVersion: FORMAT_VERSION,
          app: 'PlanBid',
          exportedAt: new Date().toISOString(),
        },
        null,
        2,
      ),
    ),
    'project.json': strToU8(JSON.stringify(project, null, 2)),
  };
  for (const doc of project.documents) {
    const bytes = documents.get(doc.id);
    if (!bytes) throw new Error(`Missing PDF for "${doc.fileName}".`);
    // PDFs are already compressed; storing them as-is is much faster.
    files[`documents/${doc.id}.pdf`] = [bytes, { level: 0 }];
  }
  return zipSync(files, { level: 6 });
}

/** A zip file starts with "PK\x03\x04". */
export function looksLikeZip(data: Uint8Array): boolean {
  return (
    data.length > 4 && data[0] === 0x50 && data[1] === 0x4b && data[2] === 0x03 && data[3] === 0x04
  );
}

export function decodePlanbid(data: Uint8Array): PlanbidContents {
  if (!looksLikeZip(data)) throw new ProjectFormatError('This isn’t a .planbid file.');
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data);
  } catch {
    throw new ProjectFormatError('This .planbid file is damaged.');
  }
  const manifestRaw = files['manifest.json'];
  const projectRaw = files['project.json'];
  if (!manifestRaw || !projectRaw) throw new ProjectFormatError('This isn’t a .planbid file.');

  const manifest = parseJson(manifestRaw) as { format?: string; formatVersion?: number };
  if (manifest.format !== FORMAT) throw new ProjectFormatError('This isn’t a .planbid file.');
  if (typeof manifest.formatVersion !== 'number' || manifest.formatVersion > FORMAT_VERSION) {
    throw new ProjectFormatError(
      'This file was made by a newer version of PlanBid. Reload the app to update, then try again.',
    );
  }

  const project = migrateProject(parseJson(projectRaw));
  const documents = new Map<string, Uint8Array>();
  for (const doc of project.documents) {
    const bytes = files[`documents/${doc.id}.pdf`];
    if (!bytes) throw new ProjectFormatError(`This file is missing the PDF "${doc.fileName}".`);
    documents.set(doc.id, bytes);
  }
  return { project, documents };
}

function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(strFromU8(bytes));
  } catch {
    throw new ProjectFormatError('This .planbid file is damaged.');
  }
}

/** A filesystem-safe file name for a project, e.g. "Smith Residence E-Set.planbid". */
export function projectFileName(name: string): string {
  const safe = [...name]
    .map((ch) => (ch.charCodeAt(0) < 32 ? ' ' : ch)) // control characters
    .join('')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return (safe || 'PlanBid project') + FILE_EXTENSION;
}
