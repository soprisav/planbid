/** Constructors for model objects with sensible defaults. */

import {
  SCHEMA_VERSION,
  type CableRun,
  type CableType,
  type DeviceAttrs,
  type ProjectSettings,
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
    schematicBlocks: [],
    connections: [],
    schematicFrames: [],
    settings: {
      units: 'imperial',
      lengthDenominator: 8,
      defaultSlackPercent: 10,
      defaultEndAllowanceFt: 10,
    },
    cableTypes: defaultCableTypes(),
  };
}

/**
 * The generic cable types every new project starts with. Names only: no
 * brands, part numbers or prices (users add their own). Colors are chosen to
 * read apart on a busy plan; label prefixes follow the usual trade shorthand.
 */
export function defaultCableTypes(): CableType[] {
  const t = (name: string, labelPrefix: string, color: string, dash?: number[]): CableType => ({
    id: newId(),
    name,
    labelPrefix,
    color,
    ...(dash ? { dash } : {}),
    productRef: null,
  });
  return [
    t('Cat6', 'D', '#364fc7'),
    t('Cat6 plenum', 'D', '#364fc7', [8, 4]),
    t('16/4 speaker', 'S', '#d6336c'),
    t('14/4 speaker', 'S', '#c92a2a'),
    t('RG6 coax', 'V', '#2f9e44'),
    t('HDMI', 'V', '#0c8599', [8, 4]),
    t('22/4 control', 'C', '#7048e8'),
    irEmitterType(),
    t('Fiber', 'F', '#9a6700', [2, 3]),
    powerType(),
  ];
}

/** Power: from an outlet, UPS or PDU to the gear (dash-dot, so it never reads as signal). */
export function powerType(): CableType {
  return {
    id: newId(),
    name: 'Power',
    labelPrefix: 'P',
    color: '#343a40',
    dash: [8, 3, 2, 3],
    productRef: null,
  };
}

/** IR emitter cable (control processor IR port to an emitter on the source). */
export function irEmitterType(): CableType {
  return {
    id: newId(),
    name: 'IR emitter',
    labelPrefix: 'IR',
    color: '#862e9c',
    dash: [3, 3],
    productRef: null,
  };
}

/** A cable run along `points`, with the project's default allowances. */
export function createCableRun(
  sheetId: Id,
  type: CableType,
  points: Point[],
  label: string,
  settings: ProjectSettings,
  opts: { fromDeviceId?: Id | null; toDeviceId?: Id | null; room?: string | null } = {},
): CableRun {
  return {
    id: newId(),
    sheetId,
    label,
    points: points.map((p) => ({ x: p.x, y: p.y })),
    cableTypeId: type.id,
    quantity: 1,
    slackPercent: settings.defaultSlackPercent,
    endAllowanceFt: settings.defaultEndAllowanceFt,
    fromDeviceId: opts.fromDeviceId ?? null,
    toDeviceId: opts.toDeviceId ?? null,
    room: opts.room ?? null,
    system: null,
    notes: '',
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

/** Schematic pages are 11×17 landscape, in points. */
export const SCHEMATIC_PAGE = { width: 1224, height: 792 };

/** A blank schematic page (no PDF behind it). */
export function createSchematicSheet(name: string): Sheet {
  return {
    id: newId(),
    kind: 'schematic',
    documentId: '',
    pageIndex: -1,
    name,
    autoNamed: false,
    number: null,
    title: null,
    tags: [],
    analyzed: true, // nothing for sheet recognition to read
    width: SCHEMATIC_PAGE.width,
    height: SCHEMATIC_PAGE.height,
    scale: null,
    // Boxes that read at the whole-page view on a laptop.
    schematicScale: 1.5,
  };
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
