/** Constructors for model objects with sensible defaults. */

import {
  SCHEMA_VERSION,
  type DeviceAttrs,
  type Device,
  type SymbolDef,
  type Id,
  type Measurement,
  type MeasurementKind,
  type PdfDocumentRef,
  type Point,
  type Project,
  type Sheet,
} from './types';

export function newId(): Id {
  return crypto.randomUUID();
}

export function createProject(name: string, now = new Date()): Project {
  const ts = now.toISOString();
  return {
    schemaVersion: SCHEMA_VERSION,
    id: newId(),
    name,
    createdAt: ts,
    updatedAt: ts,
    documents: [],
    sheets: [],
    devices: [],
    cableRuns: [],
    measurements: [],
    markups: [],
    cableTypes: [],
    settings: {
      units: 'imperial',
      lengthDenominator: 8,
      defaultSlackPercent: 10,
      defaultEndAllowanceFt: 0,
    },
  };
}

export interface PageSize {
  width: number;
  height: number;
}

/** One sheet per page of a document, named "Page N" until the user renames it. */
export function createSheets(doc: PdfDocumentRef, pageSizes: readonly PageSize[]): Sheet[] {
  return pageSizes.map((size, i) => ({
    id: newId(),
    documentId: doc.id,
    pageIndex: i,
    name: `Page ${i + 1}`,
    autoNamed: true,
    number: null,
    title: null,
    tags: [],
    analyzed: false,
    width: size.width,
    height: size.height,
    scale: null,
  }));
}

export function createMeasurement(
  sheetId: Id,
  kind: MeasurementKind,
  points: Point[],
): Measurement {
  return { id: newId(), sheetId, kind, points: points.map((p) => ({ ...p })) };
}

/** Strip a filename's extension for use as a default project name. */
export function projectNameFromFile(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '') || 'Untitled project';
}

/** A device placed from a symbol, with the symbol's defaults filled in. */
export function createDevice(
  symbol: SymbolDef,
  sheetId: Id,
  position: Point,
  tag: string,
  opts: { room?: string | null; system?: string | null } = {},
): Device {
  return {
    id: newId(),
    symbolId: symbol.id,
    trade: symbol.trade,
    sheetId,
    position: { x: position.x, y: position.y },
    rotation: 0,
    tag,
    attrs: { ...symbol.defaultAttrs },
    room: opts.room ?? null,
    system: opts.system ?? symbol.defaultSystem ?? null,
    productRef: symbol.defaultProduct,
    manufacturer: null,
    model: null,
    quantity: 1,
    laborHours: null,
    notes: '',
    custom: {},
  };
}

export const EMPTY_ATTRS: DeviceAttrs = { mount: '', tech: '', ref: '', tech2: '' };
