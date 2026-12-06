/** Cable run helpers: footage, labels, device attachments. */

import { cableFootage, formatFeetRoundedUp, type CableFootage } from '../core/cable';
import type { Point } from '../core/geometry';
import { nextTag } from '../symbols/tags';
import type { CableRun, CableType, Device, Id, SheetScale } from './types';

/** Real footage for a run, or null when its sheet has no scale yet. */
export function runFootage(run: CableRun, scale: SheetScale | null): CableFootage | null {
  if (!scale) return null;
  return cableFootage(run.points, scale.realInchesPerPoint, run);
}

/** Next label for a cable type: D-001, D-002… numbered across every run with that prefix. */
/** The next free label for this type, counting plan runs and schematic connections alike. */
export function nextCableLabel(type: CableType, runs: readonly { label: string }[]): string {
  const prefix = type.labelPrefix.trim().toUpperCase() || 'C';
  return nextTag(
    prefix,
    runs.map((r) => r.label),
    3,
  );
}

/** The device (on this sheet) whose position is exactly `p`, i.e. a point snapped to it. */
export function deviceAt(devices: readonly Device[], sheetId: Id, p: Point): Device | null {
  return (
    devices.find(
      (d) =>
        d.sheetId === sheetId &&
        Math.abs(d.position.x - p.x) < 1e-6 &&
        Math.abs(d.position.y - p.y) < 1e-6,
    ) ?? null
  );
}

/** Which devices a run's ends sit on (after drawing or dragging an end). */
export function attachments(
  points: readonly Point[],
  devices: readonly Device[],
  sheetId: Id,
): { fromDeviceId: Id | null; toDeviceId: Id | null } {
  const first = points[0];
  const last = points[points.length - 1];
  return {
    fromDeviceId: first ? (deviceAt(devices, sheetId, first)?.id ?? null) : null,
    toDeviceId: last && points.length > 1 ? (deviceAt(devices, sheetId, last)?.id ?? null) : null,
  };
}

/**
 * The room a new run belongs to: its starting device's room, else its ending
 * device's (a run drawn from open space to a device), else none.
 */
export function runRoom(
  devices: readonly Device[],
  ends: { fromDeviceId: Id | null; toDeviceId: Id | null },
): string | null {
  const room = (id: Id | null) => (id ? devices.find((d) => d.id === id)?.room || null : null);
  return room(ends.fromDeviceId) ?? room(ends.toDeviceId);
}

export interface CableTotal {
  type: CableType;
  runs: number;
  /** Real inches; runs on unscaled sheets are counted in `unscaled` instead. */
  total: number;
  unscaled: number;
}

/** Footage per cable type over `runs` (sheet scale looked up per run). */
export function cableTotals(
  runs: readonly CableRun[],
  types: readonly CableType[],
  scaleOf: (sheetId: Id) => SheetScale | null,
): CableTotal[] {
  const byType = new Map<Id, CableTotal>();
  for (const r of runs) {
    const type = types.find((t) => t.id === r.cableTypeId);
    if (!type) continue;
    const row = byType.get(type.id) ?? { type, runs: 0, total: 0, unscaled: 0 };
    row.runs += 1;
    const f = runFootage(r, scaleOf(r.sheetId));
    if (f) row.total += f.total;
    else row.unscaled += 1;
    byType.set(type.id, row);
  }
  return types.flatMap((t) => byType.get(t.id) ?? []);
}

/** What a run's tag on the plan says: "2× D-001 · 42'". */
export function runLabel(run: CableRun, scale: SheetScale | null): string {
  const f = runFootage(run, scale);
  const qty = run.quantity > 1 ? `${run.quantity}× ` : '';
  return `${qty}${run.label || 'Cable'}${f ? ` · ${formatFeetRoundedUp(f.total)}` : ''}`;
}
