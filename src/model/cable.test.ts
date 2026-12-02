import { beforeEach, describe, expect, it } from 'vitest';
import { useProjectStore } from '../store/projectStore';
import { attachments, cableTotals, nextCableLabel, runLabel, runRoom } from './cable';
import { createCableRun, createProject, defaultCableTypes } from './factories';
import { migrateProject } from './migrations';
import { SCHEMA_VERSION, type Device, type SheetScale } from './types';

const QUARTER: SheetScale = { realInchesPerPoint: 48 / 72, source: 'preset', label: '1/4"' };
const types = defaultCableTypes();
const cat6 = types[0];
const speaker = types.find((t) => t.labelPrefix === 'S')!;
const settings = createProject('x').settings;
const dev = (id: string, x: number, y: number): Device =>
  ({ id, sheetId: 's1', position: { x, y } }) as Device;

describe('cable defaults', () => {
  it('new projects get generic cable types and 10% + 10 ft allowances', () => {
    const p = createProject('x');
    expect(p.cableTypes.map((t) => t.name)).toContain('Cat6');
    expect(p.settings).toMatchObject({ defaultSlackPercent: 10, defaultEndAllowanceFt: 10 });
  });
});

describe('nextCableLabel', () => {
  it('numbers runs per prefix with three digits', () => {
    const r1 = createCableRun('s1', cat6, [], 'D-001', settings);
    const r2 = createCableRun('s1', speaker, [], 'S-004', settings);
    expect(nextCableLabel(cat6, [r1, r2])).toBe('D-002');
    expect(nextCableLabel(speaker, [r1, r2])).toBe('S-005');
    // Two types sharing a prefix (Cat6 and Cat6 plenum) share one sequence.
    expect(nextCableLabel(types[1], [r1])).toBe('D-002');
  });
});

describe('attachments', () => {
  it('attaches ends that sit exactly on a device', () => {
    const devices = [dev('a', 10, 10), dev('b', 100, 10)];
    expect(
      attachments(
        [
          { x: 10, y: 10 },
          { x: 50, y: 50 },
          { x: 100, y: 10 },
        ],
        devices,
        's1',
      ),
    ).toEqual({
      fromDeviceId: 'a',
      toDeviceId: 'b',
    });
    expect(
      attachments(
        [
          { x: 11, y: 10 },
          { x: 50, y: 50 },
        ],
        devices,
        's1',
      ),
    ).toEqual({
      fromDeviceId: null,
      toDeviceId: null,
    });
  });
});

describe('runRoom', () => {
  const devices = [
    { ...dev('spk', 0, 0), room: 'Living' },
    { ...dev('rack', 50, 0), room: 'Coats closet' },
    { ...dev('wap', 90, 0), room: null },
  ] as Device[];

  it("takes the starting device's room", () => {
    expect(runRoom(devices, { fromDeviceId: 'spk', toDeviceId: 'rack' })).toBe('Living');
    expect(runRoom(devices, { fromDeviceId: 'rack', toDeviceId: 'spk' })).toBe('Coats closet');
  });

  it("falls back to the ending device's room", () => {
    expect(runRoom(devices, { fromDeviceId: null, toDeviceId: 'rack' })).toBe('Coats closet');
    expect(runRoom(devices, { fromDeviceId: 'wap', toDeviceId: 'spk' })).toBe('Living');
  });

  it('is blank with no device room at either end', () => {
    expect(runRoom(devices, { fromDeviceId: null, toDeviceId: null })).toBeNull();
    expect(runRoom(devices, { fromDeviceId: 'wap', toDeviceId: 'gone' })).toBeNull();
  });
});

describe('cableTotals and runLabel', () => {
  it('adds footage per type and flags runs on unscaled sheets', () => {
    // 72 pt = 4 ft at 1/4"; 4 × 1.1 + 10 = 14.4 ft per run
    const a = createCableRun(
      's1',
      cat6,
      [
        { x: 0, y: 0 },
        { x: 72, y: 0 },
      ],
      'D-001',
      settings,
    );
    const b = {
      ...createCableRun(
        's2',
        cat6,
        [
          { x: 0, y: 0 },
          { x: 72, y: 0 },
        ],
        'D-002',
        settings,
      ),
      quantity: 2,
    };
    const rows = cableTotals([a, b], types, (id) => (id === 's1' ? QUARTER : null));
    expect(rows).toHaveLength(1);
    expect(rows[0].runs).toBe(2);
    expect(rows[0].total / 12).toBeCloseTo(14.4);
    expect(rows[0].unscaled).toBe(1);
    expect(runLabel(a, QUARTER)).toBe("D-001 · 15'");
    expect(runLabel(b, null)).toBe('2× D-002');
  });
});

describe('cable runs in the store', () => {
  const store = () => useProjectStore.getState();
  beforeEach(() => {
    store().newProjectFromPdf({ id: 'd', fileName: 'set.pdf', sha256: 'x', pageCount: 1 }, [
      { width: 100, height: 100 },
    ]);
  });
  const setup = () => {
    const sheetId = store().project!.sheets[0].id;
    const device = { ...dev('spk', 10, 10), sheetId } as Device;
    store().addDevice({ ...device, attrs: { mount: '', tech: '', ref: '', tech2: '' } } as Device);
    const type = store().project!.cableTypes[0];
    const run = createCableRun(
      sheetId,
      type,
      [
        { x: 10, y: 10 },
        { x: 50, y: 10 },
      ],
      'D-001',
      settings,
      {
        fromDeviceId: 'spk',
      },
    );
    store().addCableRun(run);
    return { run, type };
  };
  it('moves the attached end when its device moves, as one undo step', () => {
    const { run } = setup();
    store().moveDevice('spk', { x: 20, y: 30 });
    expect(store().project!.cableRuns[0].points[0]).toEqual({ x: 20, y: 30 });
    store().undo();
    expect(store().project!.cableRuns[0].points[0]).toEqual({ x: 10, y: 10 });
    expect(store().project!.cableRuns[0].id).toBe(run.id);
  });
  it('detaches runs (but keeps them) when their device is deleted', () => {
    setup();
    store().removeDevice('spk');
    expect(store().project!.cableRuns[0].fromDeviceId).toBeNull();
  });
  it('refuses to remove a cable type that runs still use', () => {
    const { run, type } = setup();
    expect(store().removeCableType(type.id)).toBe(false);
    store().removeCableRun(run.id);
    expect(store().removeCableType(type.id)).toBe(true);
  });
});

describe('migrating to v4', () => {
  it('gives old projects the starter cable types, labels and a 10 ft allowance', () => {
    const v3 = {
      ...createProject('old'),
      schemaVersion: 3,
      cableTypes: [],
      settings: { ...settings, defaultEndAllowanceFt: 0 },
    };
    const p = migrateProject(v3);
    expect(p.schemaVersion).toBe(SCHEMA_VERSION);
    expect(p.cableTypes.length).toBeGreaterThan(0);
    expect(p.settings.defaultEndAllowanceFt).toBe(10);
  });
});
