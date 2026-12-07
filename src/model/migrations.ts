/**
 * Bring saved projects up to the current schema.
 *
 * Every saved project carries `schemaVersion`. When the shape changes, bump
 * SCHEMA_VERSION in types.ts and add a step here that upgrades the previous
 * version. Projects from a *newer* PlanBid are refused rather than guessed at.
 */

import { defaultCableTypes, irEmitterType, powerType } from './factories';
import { SCHEMA_VERSION, type Project } from './types';

export class ProjectFormatError extends Error {}

type Raw = Record<string, unknown>;

/** Upgrade steps, keyed by the version they upgrade *from*. */
const STEPS: Record<number, (p: Raw) => Raw> = {
  // v1 → v2: sheet recognition fields (M3.5).
  1: (p) => ({
    ...p,
    schemaVersion: 2,
    sheets: (p.sheets as Raw[]).map((s) => ({
      ...s,
      autoNamed: true,
      number: null,
      title: null,
      tags: [],
      analyzed: false,
    })),
  }),
  // v2 → v3: ANSI/J-STD-710 text attributes on devices. Quick picks that used
  // to be separate drawings (ceiling vs in-wall speaker…) now share one standard
  // symbol and differ by their letters, so existing devices get those letters.
  2: (p) => ({
    ...p,
    schemaVersion: 3,
    devices: ((p.devices as Raw[] | undefined) ?? []).map((d) => ({
      ...d,
      attrs: { ...EMPTY, ...(V3_ATTRS[d.symbolId as string] ?? {}) },
    })),
  }),
  // v3 → v4: cable runs (M6). Types get label prefixes, runs get labels; a
  // project with no cable types gets the generic starter set, and the default
  // end allowance (never editable before) becomes 10 ft.
  3: (p) => {
    const settings = { ...(p.settings as Raw) };
    if (!settings.defaultEndAllowanceFt) settings.defaultEndAllowanceFt = 10;
    const types = (p.cableTypes as Raw[] | undefined) ?? [];
    return {
      ...p,
      schemaVersion: 4,
      settings,
      cableTypes: types.length
        ? types.map((t) => ({ labelPrefix: 'C', ...t }))
        : defaultCableTypes(),
      cableRuns: ((p.cableRuns as Raw[] | undefined) ?? []).map((r) => ({ label: '', ...r })),
    };
  },
  // v4 → v5: markup styles gained optional fill opacity, dashes, arrowheads, bold and boxed
  // text. Nothing to convert (absent means the old look); the bump keeps an older PlanBid from
  // opening a newer file and quietly dropping those styles.
  4: (p) => ({ ...p, schemaVersion: 5 }),
  // v5 → v6: callout markups. Nothing to convert; the bump keeps an older PlanBid from
  // opening a file with a kind of markup it can't draw.
  5: (p) => ({ ...p, schemaVersion: 6 }),
  // v6 → v7: ellipse markups (stored like boxes). Nothing to convert.
  6: (p) => ({ ...p, schemaVersion: 7 }),
  // v7 → v8: freehand pen markups. Nothing to convert.
  7: (p) => ({ ...p, schemaVersion: 8 }),
  // v8 → v9: polygon clouds. Nothing to convert.
  8: (p) => ({ ...p, schemaVersion: 9 }),
  // v9 → v10: the masking screen symbol was retired (too niche); those devices become
  // projection screens, keeping their tag, letters and notes.
  9: (p) => ({
    ...p,
    schemaVersion: 10,
    devices: ((p.devices as Raw[] | undefined) ?? []).map((d) =>
      d.symbolId === 'av.masking-screen' ? { ...d, symbolId: 'av.screen' } : d,
    ),
  }),
  // v10 → v11: devices can carry a size (TVs, screens). Nothing to convert.
  10: (p) => ({ ...p, schemaVersion: 11 }),
  // v11 → v12: schematic pages (sheets with kind 'schematic') and the blocks on them.
  11: (p) => ({ ...p, schemaVersion: 12, schematicBlocks: [] }),
  // v12 → v13: connections between boxes on schematic pages.
  12: (p) => ({ ...p, schemaVersion: 13, connections: [] }),
  // v13 → v14: port names on connections, box size per schematic page (both optional),
  // and an IR emitter cable type for projects that don't have one.
  13: (p) => {
    const types = Array.isArray(p.cableTypes) ? (p.cableTypes as { labelPrefix?: string }[]) : [];
    const hasIr = types.some((t) => t.labelPrefix === 'IR');
    return {
      ...p,
      schemaVersion: 14,
      cableTypes: hasIr ? types : [...types, irEmitterType()],
    };
  },
  // v14 → v15: the default "HDMI / HDBaseT" cable type is just "HDMI" (HDBaseT runs over
  // Cat6). Only the untouched default name changes; a renamed type is left alone.
  14: (p) => ({
    ...p,
    schemaVersion: 15,
    cableTypes: Array.isArray(p.cableTypes)
      ? (p.cableTypes as { name?: string }[]).map((t) =>
          t.name === 'HDMI / HDBaseT' ? { ...t, name: 'HDMI' } : t,
        )
      : p.cableTypes,
  }),
  // v15 → v16: room/rack frames on schematic pages, and a rack on devices (optional).
  15: (p) => ({ ...p, schemaVersion: 16, schematicFrames: [] }),
  // v16 → v17: a Power cable type (outlet or PDU to the gear), unless there's one already.
  16: (p) => {
    const types = Array.isArray(p.cableTypes) ? (p.cableTypes as { name?: string }[]) : [];
    const hasPower = types.some((t) => /\bpower\b/i.test(t.name ?? ''));
    return {
      ...p,
      schemaVersion: 17,
      cableTypes: hasPower ? types : [...types, powerType()],
    };
  },
};

const EMPTY = { mount: '', tech: '', ref: '', tech2: '' };
/** Letters each pre-v3 symbol now carries (matches the library.json files). */
const V3_ATTRS: Record<string, Partial<typeof EMPTY>> = {
  'av.ceiling-speaker': { mount: 'C' },
  'av.inwall-speaker': { mount: 'W' },
  'av.subwoofer': { tech: 'S' },
  'av.hdmi-location': { tech: 'AV' },
  'av.shade-blackout': { tech: 'M', tech2: 'BO' },
  'av.shade-solar': { tech: 'M', tech2: 'SOL' },
  'electrical.gfci-receptacle': { tech: 'GFCI' },
  'electrical.wp-receptacle': { tech: 'WP' },
  'electrical.usb-receptacle': { tech: 'USB' },
  'electrical.floor-receptacle': { mount: 'FL' },
  'electrical.240v-receptacle': { tech: '240V' },
  'electrical.switch-3way': { tech: '3W' },
  'electrical.switch-4way': { tech: '4W' },
  'electrical.dimmer': { tech: 'DMR' },
  'electrical.occupancy-switch': { tech: 'OY' },
};

export function migrateProject(input: unknown): Project {
  if (!input || typeof input !== 'object') throw new ProjectFormatError('Not a PlanBid project.');
  let p = { ...(input as Raw) };
  const version = p.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new ProjectFormatError('Not a PlanBid project (missing version).');
  }
  let v: number = version;
  if (v > SCHEMA_VERSION) {
    throw new ProjectFormatError(
      'This project was saved by a newer version of PlanBid. Reload the app to update, then try again.',
    );
  }
  while (v < SCHEMA_VERSION) {
    const step = STEPS[v];
    if (!step) throw new ProjectFormatError(`Can't upgrade projects from version ${v}.`);
    p = step(p);
    v = p.schemaVersion as number;
  }
  if (typeof p.id !== 'string' || !Array.isArray(p.sheets) || !Array.isArray(p.documents)) {
    throw new ProjectFormatError('This project file is damaged.');
  }
  // Tolerate missing collections (e.g. hand-edited files) rather than crashing later.
  for (const key of [
    'devices',
    'cableRuns',
    'measurements',
    'markups',
    'cableTypes',
    'schematicBlocks',
    'connections',
    'schematicFrames',
  ]) {
    if (!Array.isArray(p[key])) p[key] = [];
  }
  return p as unknown as Project;
}
