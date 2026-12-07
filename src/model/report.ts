/**
 * Takeoff reports: filtered device and cable tables, and the symbol legend.
 * Each table is plain data (columns + rows) so the screen and the CSV export
 * show exactly the same thing. Pure: symbol info is passed in.
 */

import { connectionOnPage } from './connection';
import { formatFeetRoundedUp } from '../core/cable';
import type { Cell } from '../core/csv';
import { cableTotals, runFootage } from './cable';
import { formatSize } from './deviceLabel';
import type {
  CableRun,
  CableType,
  Connection,
  Device,
  DeviceAttrs,
  Id,
  Project,
  SymbolDef,
  Trade,
} from './types';

export interface ReportFilter {
  sheetId: Id | 'all';
  room: string | 'all';
  /** Devices only (runs have no rack); connections by either end. */
  rack: string | 'all';
  system: string | 'all';
  trade: Trade | 'all';
}

export const NO_FILTER: ReportFilter = {
  sheetId: 'all',
  room: 'all',
  rack: 'all',
  system: 'all',
  trade: 'all',
};

/** What the report needs to know about a symbol. */
export interface SymbolInfo {
  def: Pick<SymbolDef, 'id' | 'name' | 'category' | 'trade' | 'defaultLaborHours'>;
  /** "CODE – Meaning" suggestions for its technology letters. */
  techOptions: readonly string[];
}
export type SymbolLookup = (id: string) => SymbolInfo | undefined;

export interface Table {
  columns: string[];
  rows: Cell[][];
  /** Optional totals row, shown bold and exported last. */
  footer?: Cell[];
}

/** "(none)" groups devices or runs with no room / system. */
export const NONE = '(none)';
const matches = (value: string | null, want: string) => want === 'all' || (value ?? NONE) === want;

export function filterDevices(p: Project, f: ReportFilter): Device[] {
  return p.devices.filter(
    (d) =>
      (f.sheetId === 'all' || d.sheetId === f.sheetId) &&
      matches(d.room, f.room) &&
      matches(d.rack ?? null, f.rack) &&
      matches(d.system, f.system) &&
      (f.trade === 'all' || d.trade === f.trade),
  );
}

/** Cable runs have no trade; a trade filter only applies to devices. */
export function filterRuns(p: Project, f: ReportFilter): CableRun[] {
  return p.cableRuns.filter(
    (r) =>
      (f.sheetId === 'all' || r.sheetId === f.sheetId) &&
      matches(r.room, f.room) &&
      matches(r.system, f.system),
  );
}

/**
 * Schematic connections for a filter: on the chosen page, with either end's
 * device in the chosen room / system. A trade filter doesn't apply.
 */
export function filterConnections(p: Project, f: ReportFilter): Connection[] {
  const deviceOf = (blockId: Id) => {
    const b = p.schematicBlocks.find((x) => x.id === blockId);
    return p.devices.find((d) => d.id === b?.deviceId);
  };
  const blocksById = new Map(p.schematicBlocks.map((b) => [b.id, b]));
  return p.connections.filter((c) => {
    if (f.sheetId !== 'all' && !connectionOnPage(c, blocksById, f.sheetId)) return false;
    const ends = [deviceOf(c.fromBlockId), deviceOf(c.toBlockId)];
    return (
      ends.some((d) => matches(d?.room ?? null, f.room)) &&
      ends.some((d) => matches(d?.rack ?? null, f.rack)) &&
      ends.some((d) => matches(d?.system ?? null, f.system))
    );
  });
}

/** Every connection: label, cable, from and to (tag and what it is), page, notes. */
export function connectionList(
  p: Project,
  connections: readonly Connection[],
  lookup: SymbolLookup,
): Table {
  const end = (blockId: Id): [string, string] => {
    const b = p.schematicBlocks.find((x) => x.id === blockId);
    const d = p.devices.find((x) => x.id === b?.deviceId);
    if (!d) return ['', ''];
    const what = [d.manufacturer, d.model].filter(Boolean).join(' ');
    return [d.tag, what || (lookup(d.symbolId)?.def.name ?? d.symbolId)];
  };
  const sorted = [...connections].sort((a, b) =>
    a.label.localeCompare(b.label, undefined, { numeric: true }),
  );
  // "Video" or, for a line that continues on another page, "Video → Audio".
  const pageName = (blockId: Id) => {
    const b = p.schematicBlocks.find((x) => x.id === blockId);
    return p.sheets.find((s) => s.id === b?.sheetId)?.name ?? '';
  };
  const pagesOf = (c: Connection) => {
    const a = pageName(c.fromBlockId);
    const b = pageName(c.toBlockId);
    return a === b ? a : `${a} → ${b}`;
  };
  return {
    columns: [
      'Label',
      'Cable',
      'From',
      'From device',
      'From port',
      'To',
      'To device',
      'To port',
      'Page',
      'Notes',
    ],
    rows: sorted.map((c) => [
      c.label,
      p.cableTypes.find((t) => t.id === c.cableTypeId)?.name ?? '',
      ...end(c.fromBlockId),
      c.fromPort ?? '',
      ...end(c.toBlockId),
      c.toPort ?? '',
      pagesOf(c),
      c.notes,
    ]),
  };
}

/** Rooms and systems in use, for the filter menus. */
export function filterOptions(p: Project): {
  rooms: string[];
  racks: string[];
  systems: string[];
} {
  const rooms = new Set<string>();
  const racks = new Set<string>();
  const systems = new Set<string>();
  for (const x of [...p.devices, ...p.cableRuns]) {
    rooms.add(x.room ?? NONE);
    systems.add(x.system ?? NONE);
  }
  for (const d of p.devices) racks.add(d.rack ?? NONE);
  const sort = (s: Set<string>) =>
    [...s].sort((a, b) => (a === NONE ? 1 : b === NONE ? -1 : a.localeCompare(b)));
  // No rack filter until some device has a rack.
  return { rooms: sort(rooms), racks: racks.size > 1 ? sort(racks) : [], systems: sort(systems) };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const laborEach = (d: Device, sym: SymbolInfo | undefined) =>
  d.laborHours ?? sym?.def.defaultLaborHours ?? null;
const letters = (d: Device) =>
  [d.attrs.mount, d.attrs.tech, d.attrs.ref, d.attrs.tech2].filter(Boolean).join(' ');

/** One row per device type: quantity and labor. */
export function deviceSummary(devices: readonly Device[], lookup: SymbolLookup): Table {
  const rows = new Map<string, { qty: number; labor: number; laborKnown: boolean }>();
  for (const d of devices) {
    const r = rows.get(d.symbolId) ?? { qty: 0, labor: 0, laborKnown: true };
    r.qty += d.quantity;
    const l = laborEach(d, lookup(d.symbolId));
    if (l === null) r.laborKnown = false;
    else r.labor += l * d.quantity;
    rows.set(d.symbolId, r);
  }
  const sorted = [...rows.entries()].sort(([a], [b]) => {
    const sa = lookup(a)?.def,
      sb = lookup(b)?.def;
    return (
      (sa?.trade ?? '').localeCompare(sb?.trade ?? '') ||
      (sa?.category ?? '').localeCompare(sb?.category ?? '') ||
      (sa?.name ?? a).localeCompare(sb?.name ?? b)
    );
  });
  let qty = 0;
  let labor = 0;
  const out: Cell[][] = sorted.map(([id, r]) => {
    const s = lookup(id)?.def;
    qty += r.qty;
    labor += r.labor;
    return [s?.category ?? '', s?.name ?? id, r.qty, r.laborKnown ? round2(r.labor) : null];
  });
  return {
    columns: ['Category', 'Device', 'Qty', 'Labor hrs'],
    rows: out,
    footer: ['', 'Total', qty, round2(labor)],
  };
}

/** One row per device. */
export function deviceList(p: Project, devices: readonly Device[], lookup: SymbolLookup): Table {
  const sheetName = (id: Id) => p.sheets.find((s) => s.id === id)?.name ?? '';
  const sorted = [...devices].sort((a, b) =>
    a.tag.localeCompare(b.tag, undefined, { numeric: true }),
  );
  return {
    columns: [
      'Tag',
      'Device',
      'Size',
      'Letters',
      'Room',
      'Rack',
      'System',
      'Sheet',
      'Manufacturer',
      'Model',
      'Qty',
      'Labor hrs',
      'Notes',
    ],
    rows: sorted.map((d) => {
      const sym = lookup(d.symbolId);
      const l = laborEach(d, sym);
      return [
        d.tag,
        sym?.def.name ?? d.symbolId,
        d.size ? formatSize(d.size) : '',
        letters(d),
        d.room ?? '',
        d.rack ?? '',
        d.system ?? '',
        sheetName(d.sheetId),
        d.manufacturer ?? '',
        d.model ?? '',
        d.quantity,
        l === null ? null : round2(l * d.quantity),
        d.notes,
      ];
    }),
  };
}

const feet = (inches: number) => Math.ceil(inches / 12 - 1e-9);

/** Footage per cable type (whole feet, rounded up). */
export function cableSummary(p: Project, runs: readonly CableRun[]): Table {
  const scaleOf = (id: Id) => p.sheets.find((s) => s.id === id)?.scale ?? null;
  const totals = cableTotals(runs, p.cableTypes, scaleOf);
  const rows: Cell[][] = totals.map((t) => [
    t.type.name,
    t.runs,
    runs.filter((r) => r.cableTypeId === t.type.id).reduce((n, r) => n + r.quantity, 0),
    feet(t.total),
    t.unscaled ? `${t.unscaled} run(s) on unscaled sheets not counted` : '',
  ]);
  return {
    columns: ['Cable', 'Runs', 'Cables', 'Total ft', 'Note'],
    rows,
  };
}

/** One row per cable run. */
export function cableList(p: Project, runs: readonly CableRun[]): Table {
  const sheet = (id: Id) => p.sheets.find((s) => s.id === id);
  const tag = (id: Id | null) => (id ? (p.devices.find((d) => d.id === id)?.tag ?? '') : '');
  const typeName = (id: Id) => p.cableTypes.find((t) => t.id === id)?.name ?? '';
  const sorted = [...runs].sort((a, b) =>
    a.label.localeCompare(b.label, undefined, { numeric: true }),
  );
  return {
    columns: [
      'Label',
      'Cable',
      'From',
      'To',
      'Room',
      'Sheet',
      'Qty',
      'Path ft',
      'Slack %',
      'Per run ft',
      'Total ft',
      'Notes',
    ],
    rows: sorted.map((r) => {
      const s = sheet(r.sheetId);
      const f = runFootage(r, s?.scale ?? null);
      return [
        r.label,
        typeName(r.cableTypeId),
        tag(r.fromDeviceId),
        tag(r.toDeviceId),
        r.room ?? '',
        s?.name ?? '',
        r.quantity,
        f ? Math.round((f.path / 12) * 10) / 10 : null,
        r.slackPercent,
        r.endAllowanceFt,
        f ? feet(f.total) : null,
        r.notes,
      ];
    }),
  };
}

export interface LegendCode {
  /** Which letter position: M, T, X or T2. */
  position: 'M' | 'T' | 'X' | 'T2';
  code: string;
  /** From the standard; null when it isn't a standard code (define it yourself). */
  meaning: string | null;
  /** Devices it appears on, for context ("Ceiling speaker, In-wall speaker"). */
  usedOn: string[];
}

export interface Legend {
  symbols: {
    id: string;
    name: string;
    category: string;
    count: number;
    /** The letters every device of this symbol shares (see sharedAttrs). */
    attrs: DeviceAttrs;
  }[];
  codes: LegendCode[];
  cableTypes: CableType[];
}

const MOUNT_MEANINGS: Record<string, string> = {
  C: 'Ceiling',
  D: 'Desk / table',
  F: 'Flush',
  FL: 'Floor',
  G: 'Ground',
  H: 'Hidden',
  M: 'Mullion',
  O: 'Outdoor',
  P: 'Pedestal',
  RK: 'Rack',
  R: 'Roof',
  REC: 'Recessed',
  S: 'Surface',
  W: 'Wall',
};

/** "S – Subwoofer" → ["S", "Subwoofer"]. */
function splitOption(o: string): [string, string] {
  const m = /^(\S+)\s+[–-]\s+(.+)$/.exec(o);
  return m ? [m[1], m[2]] : [o, ''];
}

/**
 * The letters a group of devices all share, position by position; a position
 * where they differ (or that's unique per device, like a schedule ref) is blank.
 * Icons for a group show these, not the symbol's defaults, so a row of shades
 * all marked SHR doesn't show the default SOL.
 */
export function sharedAttrs(list: readonly DeviceAttrs[]): DeviceAttrs {
  const out: DeviceAttrs = { mount: '', tech: '', ref: '', tech2: '' };
  if (!list.length) return out;
  for (const k of Object.keys(out) as (keyof DeviceAttrs)[]) {
    const first = list[0][k];
    out[k] = list.every((a) => a[k] === first) ? first : '';
  }
  return out;
}

/**
 * The legend ANSI/J-STD-710 asks for: each symbol used, and every attribute
 * letter used with what it means.
 */
export function legend(
  devices: readonly Device[],
  runs: readonly CableRun[],
  types: readonly CableType[],
  lookup: SymbolLookup,
): Legend {
  const symbols = new Map<string, Legend['symbols'][number]>();
  const attrsBySymbol = new Map<string, DeviceAttrs[]>();
  const codes = new Map<string, LegendCode>();
  for (const d of devices) {
    const sym = lookup(d.symbolId);
    const name = sym?.def.name ?? d.symbolId;
    const row = symbols.get(d.symbolId) ?? {
      id: d.symbolId,
      name,
      category: sym?.def.category ?? '',
      count: 0,
      attrs: d.attrs,
    };
    row.count += d.quantity;
    symbols.set(d.symbolId, row);
    attrsBySymbol.set(d.symbolId, [...(attrsBySymbol.get(d.symbolId) ?? []), d.attrs]);
    const add = (position: LegendCode['position'], code: string) => {
      if (!code) return;
      const key = `${position}:${code}`;
      let meaning: string | null = null;
      if (position === 'M')
        meaning =
          MOUNT_MEANINGS[code] ?? /^W(\d+)/.exec(code)?.[1]?.concat('" above floor, wall') ?? null;
      if (position === 'T' || position === 'T2') {
        const hit = sym?.techOptions.map(splitOption).find(([c]) => c === code);
        meaning = hit ? hit[1] || hit[0] : null;
      }
      if (position === 'X') meaning = 'Schedule reference';
      const existing = codes.get(key);
      if (existing) {
        if (!existing.usedOn.includes(name)) existing.usedOn.push(name);
        existing.meaning ??= meaning;
      } else codes.set(key, { position, code, meaning, usedOn: [name] });
    };
    add('M', d.attrs.mount);
    add('T', d.attrs.tech);
    add('X', d.attrs.ref);
    add('T2', d.attrs.tech2);
  }
  const order = { M: 0, T: 1, T2: 2, X: 3 };
  return {
    symbols: [...symbols.values()]
      .map((r) => ({ ...r, attrs: sharedAttrs(attrsBySymbol.get(r.id) ?? []) }))
      .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)),
    codes: [...codes.values()].sort(
      (a, b) => order[a.position] - order[b.position] || a.code.localeCompare(b.code),
    ),
    cableTypes: types.filter((t) => runs.some((r) => r.cableTypeId === t.id)),
  };
}

/** Legend as a table (for CSV). */
export function legendTable(l: Legend): Table {
  return {
    columns: ['Kind', 'Code / symbol', 'Meaning', 'Used on'],
    rows: [
      ...l.symbols.map((s): Cell[] => ['Symbol', s.name, s.category, `${s.count}`]),
      ...l.codes.map((c): Cell[] => [
        `Letter (${c.position})`,
        c.code,
        c.meaning ?? 'Not a standard code: define it',
        c.usedOn.join(', '),
      ]),
      ...l.cableTypes.map((t): Cell[] => ['Cable', t.name, `Labels ${t.labelPrefix}-###`, '']),
    ],
  };
}

/** Feet as the app shows them (for on-screen tables). */
export const showFeet = (ft: Cell) => (typeof ft === 'number' ? formatFeetRoundedUp(ft * 12) : ft);
