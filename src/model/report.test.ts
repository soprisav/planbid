import { describe, expect, it } from 'vitest';
import { createCableRun, createProject } from './factories';
import {
  NO_FILTER,
  NONE,
  cableList,
  cableSummary,
  deviceList,
  deviceSummary,
  filterDevices,
  filterOptions,
  filterRuns,
  legend,
  sharedAttrs,
  type SymbolLookup,
} from './report';
import type { Device, Project } from './types';

const SYMS: Record<string, ReturnType<SymbolLookup>> = {
  'av.ceiling-speaker': {
    def: {
      id: 'av.ceiling-speaker',
      name: 'Ceiling speaker',
      category: 'Audio / Video',
      trade: 'av',
      defaultLaborHours: 0.75,
    },
    techOptions: ['S – Subwoofer', 'P – Powered'],
  },
  'electrical.duplex-receptacle': {
    def: {
      id: 'electrical.duplex-receptacle',
      name: 'Duplex receptacle',
      category: 'Power',
      trade: 'electrical',
      defaultLaborHours: 0.5,
    },
    techOptions: ['GFCI – Ground fault'],
  },
};
const lookup: SymbolLookup = (id) => SYMS[id];

function project(): Project {
  const p = createProject('Test');
  p.sheets = [
    {
      id: 's1',
      name: 'A-101',
      scale: { realInchesPerPoint: 48 / 72, source: 'preset', label: '1/4"' },
    },
    { id: 's2', name: 'A-102', scale: null },
  ] as Project['sheets'];
  const dev = (id: string, symbolId: string, extra: Partial<Device>): Device =>
    ({
      id,
      symbolId,
      trade: symbolId.startsWith('av') ? 'av' : 'electrical',
      sheetId: 's1',
      position: { x: 0, y: 0 },
      rotation: 0,
      tag: id,
      attrs: { mount: '', tech: '', ref: '', tech2: '' },
      room: null,
      system: null,
      productRef: null,
      manufacturer: null,
      model: null,
      quantity: 1,
      laborHours: null,
      notes: '',
      custom: {},
      ...extra,
    }) as Device;
  p.devices = [
    dev('SPK-02', 'av.ceiling-speaker', {
      room: 'Living',
      system: 'Audio',
      attrs: { mount: 'C', tech: '', ref: '', tech2: 'P' },
    }),
    dev('SPK-10', 'av.ceiling-speaker', {
      room: 'Kitchen',
      system: 'Audio',
      quantity: 2,
      attrs: { mount: 'C', tech: 'S', ref: 'A3', tech2: '' },
    }),
    dev('REC-01', 'electrical.duplex-receptacle', {
      sheetId: 's2',
      attrs: { mount: 'W', tech: 'ZZ', ref: '', tech2: '' },
    }),
  ];
  const cat6 = p.cableTypes[0];
  p.cableRuns = [
    {
      ...createCableRun(
        's1',
        cat6,
        [
          { x: 0, y: 0 },
          { x: 72, y: 0 },
        ],
        'D-002',
        p.settings,
      ),
      room: 'Living',
      fromDeviceId: 'SPK-02',
    },
    {
      ...createCableRun(
        's2',
        cat6,
        [
          { x: 0, y: 0 },
          { x: 72, y: 0 },
        ],
        'D-001',
        p.settings,
      ),
    },
  ];
  return p;
}

describe('filters', () => {
  it('filter by room, system, trade and sheet', () => {
    const p = project();
    expect(filterDevices(p, { ...NO_FILTER, room: 'Living' }).map((d) => d.id)).toEqual(['SPK-02']);
    expect(filterDevices(p, { ...NO_FILTER, room: NONE }).map((d) => d.id)).toEqual(['REC-01']);
    expect(filterDevices(p, { ...NO_FILTER, trade: 'av' })).toHaveLength(2);
    expect(filterDevices(p, { ...NO_FILTER, sheetId: 's2' })).toHaveLength(1);
    // Runs ignore the trade filter.
    expect(filterRuns(p, { ...NO_FILTER, trade: 'electrical' })).toHaveLength(2);
    expect(filterOptions(p).rooms).toEqual(['Kitchen', 'Living', NONE]);
  });
});

describe('device tables', () => {
  it('summarizes quantity and labor per device type', () => {
    const t = deviceSummary(project().devices, lookup);
    expect(t.rows).toEqual([
      ['Audio / Video', 'Ceiling speaker', 3, 2.25],
      ['Power', 'Duplex receptacle', 1, 0.5],
    ]);
    expect(t.footer).toEqual(['', 'Total', 4, 2.75]);
  });
  it('lists devices in natural tag order with their letters', () => {
    const p = project();
    const t = deviceList(p, p.devices, lookup);
    expect(t.rows.map((r) => r[0])).toEqual(['REC-01', 'SPK-02', 'SPK-10']);
    expect(t.columns.slice(0, 4)).toEqual(['Tag', 'Device', 'Size', 'Letters']);
    expect(t.rows[2][3]).toBe('C S A3');
    expect(t.rows[2][2]).toBe(''); // no size
    const sized = deviceList(p, [{ ...p.devices[0], size: 85 }], lookup);
    expect(sized.rows[0][2]).toBe('85"');
    expect(t.rows[2][7]).toBe('A-101'); // after Room, Rack, System
  });
});

describe('cable tables', () => {
  it('totals footage per type and notes unscaled runs', () => {
    const p = project();
    const t = cableSummary(p, p.cableRuns);
    // one scaled run: 4 ft × 1.1 + 10 = 14.4 → 15 ft
    expect(t.rows[0].slice(0, 4)).toEqual(['Cat6', 2, 2, 15]);
    expect(String(t.rows[0][4])).toMatch(/1 run/);
  });
  it('lists runs by label with ends and footage', () => {
    const p = project();
    const t = cableList(p, p.cableRuns);
    expect(t.rows.map((r) => r[0])).toEqual(['D-001', 'D-002']);
    expect(t.rows[1].slice(2, 4)).toEqual(['SPK-02', '']);
    expect(t.rows[1][10]).toBe(15);
    expect(t.rows[0][10]).toBeNull(); // unscaled sheet
  });
});

describe('legend', () => {
  it('lists symbols used and explains every letter, flagging non-standard codes', () => {
    const p = project();
    const l = legend(p.devices, p.cableRuns, p.cableTypes, lookup);
    expect(l.symbols.map((s) => [s.name, s.count])).toEqual([
      ['Ceiling speaker', 3],
      ['Duplex receptacle', 1],
    ]);
    const code = (pos: string, c: string) =>
      l.codes.find((x) => x.position === pos && x.code === c);
    expect(code('M', 'C')?.meaning).toBe('Ceiling');
    expect(code('M', 'W')?.meaning).toBe('Wall');
    expect(code('T', 'S')?.meaning).toBe('Subwoofer');
    expect(code('T2', 'P')?.meaning).toBe('Powered');
    expect(code('T', 'ZZ')?.meaning).toBeNull();
    expect(code('X', 'A3')?.meaning).toBe('Schedule reference');
    expect(l.cableTypes.map((t) => t.name)).toEqual(['Cat6']);
  });
});

describe('sharedAttrs', () => {
  it('keeps letters every device shares and blanks the ones that differ', () => {
    const a = { mount: '', tech: 'M', ref: '110B', tech2: 'SHR' };
    const b = { mount: '', tech: 'M', ref: '112A', tech2: 'SHR' };
    expect(sharedAttrs([a, b])).toEqual({ mount: '', tech: 'M', ref: '', tech2: 'SHR' });
    expect(sharedAttrs([])).toEqual({ mount: '', tech: '', ref: '', tech2: '' });
  });
});
