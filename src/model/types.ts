/**
 * PlanBid project data model.
 *
 * COORDINATES: every Point is in *sheet space*: PDF points (1/72 inch of
 * paper), origin at the top-left of the sheet as displayed (the page's own
 * /Rotate applied), y pointing down. This equals PDF.js's viewport at scale 1.
 * Zoom, pan and screen resolution never touch stored data.
 *
 * DERIVED VALUES: lengths, areas and totals are computed from geometry + sheet
 * scale (see src/core), never stored, so re-calibrating a sheet can't leave
 * stale numbers behind.
 *
 * Bump SCHEMA_VERSION and add a migration in migrations.ts whenever a saved
 * shape changes.
 */

import type { Point } from '../core/geometry';
import type { SheetTag } from '../core/sheetInfo';
import type { Rect } from '../core/shapes';

export type { Point, Rect, SheetTag };
export type Id = string;
export type Trade = 'av' | 'electrical' | 'custom';

export const SCHEMA_VERSION = 17;

export interface Project {
  schemaVersion: typeof SCHEMA_VERSION;
  id: Id;
  name: string;
  createdAt: string; // ISO timestamp
  updatedAt: string;
  documents: PdfDocumentRef[];
  sheets: Sheet[];
  devices: Device[];
  cableRuns: CableRun[];
  measurements: Measurement[];
  markups: Markup[];
  cableTypes: CableType[];
  /** Boxes on schematic pages, each showing a device. */
  schematicBlocks: SchematicBlock[];
  /** Lines between boxes on schematic pages. */
  connections: Connection[];
  /** Room and rack frames on schematic pages. */
  schematicFrames: SchematicFrame[];
  settings: ProjectSettings;
}

export interface ProjectSettings {
  units: 'imperial'; // 'metric' later
  /** Display rounding for lengths: 1/denominator inch. */
  lengthDenominator: number;
  defaultSlackPercent: number;
  defaultEndAllowanceFt: number;
}

/** A source PDF. The bytes live in IndexedDB / the .planbid zip, keyed by id. */
export interface PdfDocumentRef {
  id: Id;
  fileName: string;
  sha256: string;
  pageCount: number;
}

/**
 * A page in the sheet list: a page of a plan PDF, or (kind 'schematic') a blank
 * page PlanBid draws itself, with no PDF behind it (documentId '', pageIndex -1).
 */
export interface Sheet {
  id: Id;
  /** Absent: a plan page from a PDF. */
  kind?: 'schematic';
  /** Schematic pages: size of boxes, lines and their text (1 = normal, 0.5–2). */
  schematicScale?: number;
  documentId: Id;
  pageIndex: number; // 0-based
  name: string; // "E-101"; defaults to "Page N"
  /** False once the user renames the sheet, so recognition never overwrites their name. */
  autoNamed: boolean;
  /** From the title block (sheet recognition); null if not found. */
  number: string | null;
  title: string | null;
  tags: SheetTag[];
  /** Whether sheet recognition has run on this sheet. */
  analyzed: boolean;
  /** Sheet size in points (as displayed). */
  width: number;
  height: number;
  scale: SheetScale | null;
}

export interface SheetScale {
  /** The one number all real-world math uses. */
  realInchesPerPoint: number;
  source: 'calibrated' | 'preset';
  label: string; // `1/4" = 1'-0"` or `Calibrated (24'-0")`
  presetId?: string;
  calibration?: { a: Point; b: Point; realInches: number };
}

/** Link to a product in a user-imported catalog (v2). By SKU so re-imports keep links. */
export interface ProductRef {
  catalogId: Id;
  sku: string;
}

/**
 * ANSI/J-STD-710 text attributes: short abbreviations drawn around a symbol
 * (e.g. "C" = ceiling-mounted loudspeaker). Empty string = not shown.
 * Positions: mount top-left, tech top-right, ref bottom-left, tech2 bottom-right.
 */
export interface DeviceAttrs {
  /** M: mounting type, e.g. C (ceiling), W (wall), W48 (wall, 48" AFF). */
  mount: string;
  /** T: primary technology, e.g. S (subwoofer), GFCI. */
  tech: string;
  /** X: legend or schedule reference. */
  ref: string;
  /** T2: secondary technology, e.g. P (powered). */
  tech2: string;
}

export interface Device {
  id: Id;
  symbolId: string; // "av.ceiling-speaker"
  trade: Trade;
  sheetId: Id;
  position: Point;
  rotation: number; // degrees
  tag: string; // "SPK-01"
  attrs: DeviceAttrs;
  room: string | null;
  /** The rack or cabinet it's mounted in ("Rack 1", "MDF"); absent or null = none. */
  rack?: string | null;
  system: string | null; // "Audio – Zone 3"
  productRef: ProductRef | null;
  manufacturer: string | null;
  model: string | null;
  quantity: number;
  /** Size in inches (a TV's or screen's diagonal), for symbols with a `sizeLabel`. */
  size?: number;
  laborHours: number | null; // null = symbol default
  notes: string;
  custom: Record<string, string>;
}

/**
 * A box on a schematic page showing one device. The block holds only where it
 * sits; tag, name, model and room come from the device, so an edit shows
 * everywhere. A device can have several blocks (flagged on the drawing).
 *
 * Plan devices live on their plan sheet. Head-end gear added on a schematic is
 * a device whose `sheetId` is a schematic page holding one of its blocks; it is
 * deleted with its last block (see model/schematic.ts).
 */
export interface SchematicBlock {
  id: Id;
  sheetId: Id;
  deviceId: Id;
  /** Center of the box, in sheet points. */
  position: Point;
}

/**
 * A labeled frame on a schematic page around the boxes in one room or rack.
 * Which boxes are in it isn't stored: it's every box on the page whose device
 * has that room (or rack), so the frame can never disagree with the devices.
 * The frame wraps around them; `position` (top-left) places it while empty.
 */
export interface SchematicFrame {
  id: Id;
  sheetId: Id;
  kind: 'room' | 'rack';
  /** The room or rack name its devices carry ("Living Room", "Rack 1"). */
  name: string;
  position: Point;
}

/**
 * A cable between two boxes on a schematic page, drawn from `fromBlockId` to
 * `toBlockId` (signal flow; the arrowhead is at the "to" end). Its path is
 * routed from where the boxes are (model/connection.ts), never stored, so it
 * follows the boxes. The label comes from the same series as plan cable runs.
 */
export interface Connection {
  id: Id;
  sheetId: Id;
  fromBlockId: Id;
  toBlockId: Id;
  cableTypeId: Id;
  /** What's written on the cable: "V-003". */
  label: string;
  /** Moves the routed line's middle leg sideways, in points (dragged to untangle lines). */
  offset?: number;
  /** Port names at each end ("HDMI Out 1", "IR 3"); absent or empty = not named. */
  fromPort?: string;
  toPort?: string;
  notes: string;
}

export interface CableType {
  id: Id;
  name: string; // "Cat6 Plenum"
  /** Start of each run's label: "D" → D-001, D-002… */
  labelPrefix: string;
  color: string;
  /** Dash pattern in screen pixels (e.g. [6, 3]); none = solid. */
  dash?: number[];
  productRef: ProductRef | null;
}

export interface CableRun {
  id: Id;
  sheetId: Id;
  /** What's written on the cable: "D-001". */
  label: string;
  points: Point[];
  cableTypeId: Id;
  /** Parallel cables pulled along this path (e.g. 2× Cat6). */
  quantity: number;
  slackPercent: number;
  /** Fixed footage added per cable: drops, service loops. */
  endAllowanceFt: number;
  fromDeviceId: Id | null;
  toDeviceId: Id | null;
  room: string | null;
  system: string | null;
  notes: string;
}

export type MeasurementKind = 'length' | 'polyline' | 'area';

export interface Measurement {
  id: Id;
  sheetId: Id;
  kind: MeasurementKind;
  points: Point[];
  label?: string;
}

export interface MarkupStyle {
  /** Line color; for text, the text color; for highlights, the highlight color. */
  stroke: string;
  strokeWidth: number; // points (paper), so it prints as drawn
  /** Highlights: their color. Boxes and clouds: an optional fill (none when absent). */
  fill?: string;
  /** How solid a box or cloud fill is, 0–1 (see DEFAULT_FILL_OPACITY when absent). */
  fillOpacity?: number;
  /** The whole markup, 0–1. */
  opacity: number;
  /** Line pattern for lines, arrows, boxes and clouds; solid when absent. */
  dash?: LineDash;
  /** Arrows only: which ends get a head; 'end' when absent. */
  heads?: ArrowHeads;
  /** Text only: bold type. */
  bold?: boolean;
  /** Text only: a white box with a border in the text color behind it. */
  boxed?: boolean;
}

export type LineDash = 'solid' | 'dashed' | 'dotted';
export type ArrowHeads = 'end' | 'both' | 'none';

/**
 * General drawing markup (clouds, arrows, notes). Unlike measurements and
 * devices it carries no takeoff data; it's for communicating on the drawing.
 * Rects are stored normalized (positive w/h). Text `position` is the top-left
 * of the first line (also for callouts); `fontSize` is in points on paper.
 */
export type Markup = { id: Id; sheetId: Id; style: MarkupStyle } & (
  | { kind: 'line' | 'arrow'; points: [Point, Point] }
  | { kind: 'rect' | 'ellipse' | 'cloud' | 'highlight'; rect: Rect }
  | { kind: 'text'; position: Point; text: string; fontSize: number }
  /** A note in a white box with a leader arrow to `tip`. `position` is the text's top-left. */
  | { kind: 'callout'; tip: Point; position: Point; text: string; fontSize: number }
  /** A freehand stroke, already thinned to the points that matter. */
  | { kind: 'pen'; points: Point[] }
  /** A revision cloud around a closed polygon (3+ corners, in click order). */
  | { kind: 'polycloud'; points: Point[] }
);

export type MarkupKind = Markup['kind'];

/** A symbol library, loaded from libraries/<id>/library.json + SVG files. */
export interface SymbolLibrary {
  id: string;
  name: string;
  version: string;
  author: string;
  license: string;
  symbols: SymbolDef[];
}

export interface SymbolDef {
  id: string; // "av.ceiling-speaker"
  name: string;
  category: string;
  trade: Trade;
  /** Restricted SVG (path/circle/rect/line, stroke/fill only) so it exports as vectors. */
  svg: string;
  tagPrefix: string; // "SPK"
  /** Drawn size in points, constant on paper like CAD annotation. */
  paperSize: number;
  defaultLaborHours: number | null;
  defaultProduct: ProductRef | null;
  defaultSystem?: string;
  /** Attributes a newly placed device starts with (the quick pick's letters). */
  defaultAttrs: DeviceAttrs;
  /** When set, devices carry a size in inches under this name (e.g. "Screen size"). */
  sizeLabel?: string;
}
