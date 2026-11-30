/**
 * Bring saved projects up to the current schema.
 *
 * Every saved project carries `schemaVersion`. When the shape changes, bump
 * SCHEMA_VERSION in types.ts and add a step here that upgrades the previous
 * version. Projects from a *newer* PlanBid are refused rather than guessed at.
 */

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
  for (const key of ['devices', 'cableRuns', 'measurements', 'markups', 'cableTypes']) {
    if (!Array.isArray(p[key])) p[key] = [];
  }
  return p as unknown as Project;
}
