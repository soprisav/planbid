import { describe, expect, it } from 'vitest';
import { MIN_ITEMS, needsBackup, SNOOZE_FOR, STALE_AFTER } from './backupReminder';

const NOW = Date.parse('2026-12-03T12:00:00Z');
const empty = { exported: {}, snoozed: {} };
const project = (itemCount: number, updatedAt = '2026-12-03T11:59:00Z') => ({
  id: 'p1',
  updatedAt,
  itemCount,
});

describe('needsBackup', () => {
  it('waits for real work', () => {
    expect(needsBackup(project(MIN_ITEMS - 1), empty, NOW)).toBe(false);
    expect(needsBackup(project(MIN_ITEMS), empty, NOW)).toBe(true);
  });

  it('stays quiet while snoozed', () => {
    const s = { exported: {}, snoozed: { p1: NOW + SNOOZE_FOR } };
    expect(needsBackup(project(50), s, NOW)).toBe(false);
    expect(needsBackup(project(50), s, NOW + SNOOZE_FOR + 1)).toBe(true);
  });

  it('after a backup, reminds only once it is old and there are changes since', () => {
    const exportedAt = NOW - STALE_AFTER - 1;
    const s = { exported: { p1: exportedAt }, snoozed: {} };
    // Changed since, and the backup is old: remind.
    expect(needsBackup(project(50), s, NOW)).toBe(true);
    // Nothing changed since the backup: no need.
    expect(needsBackup(project(50, new Date(exportedAt - 1000).toISOString()), s, NOW)).toBe(false);
    // Recent backup: no need yet.
    expect(needsBackup(project(50), { exported: { p1: NOW - 1000 }, snoozed: {} }, NOW)).toBe(
      false,
    );
  });
});
