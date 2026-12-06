import { describe, expect, it } from 'vitest';
import { copyItems, itemsCenter, translateItems, type Items } from './selection';
import type { CableRun, CableType, Device, Markup, Measurement } from './types';

const device = (id: string, tag: string, x: number, y: number): Device => ({
  id,
  symbolId: 'av.ceiling-speaker',
  trade: 'av',
  sheetId: 's1',
  position: { x, y },
  rotation: 0,
  tag,
  attrs: { mount: '', tech: '', ref: '', tech2: '' },
  room: 'Living',
  system: null,
  productRef: null,
  manufacturer: null,
  model: null,
  quantity: 1,
  laborHours: null,
  notes: '',
  custom: {},
});

const run = (id: string, label: string, from: string | null, to: string | null): CableRun => ({
  id,
  sheetId: 's1',
  label,
  points: [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ],
  cableTypeId: 't1',
  quantity: 1,
  slackPercent: 10,
  endAllowanceFt: 10,
  fromDeviceId: from,
  toDeviceId: to,
  room: null,
  system: null,
  notes: '',
});

const cableTypes: CableType[] = [
  { id: 't1', name: 'Speaker', labelPrefix: 'S', color: '#000', productRef: null },
];

const cloud: Markup = {
  id: 'm1',
  sheetId: 's1',
  kind: 'cloud',
  style: { stroke: '#e03131', strokeWidth: 2, opacity: 1 },
  rect: { x: 0, y: 0, w: 40, h: 20 },
};

const length: Measurement = {
  id: 'l1',
  sheetId: 's1',
  kind: 'length',
  points: [
    { x: 0, y: 50 },
    { x: 60, y: 50 },
  ],
};

describe('copyItems', () => {
  const a = device('a', 'SPK-01', 0, 0);
  const b = device('b', 'SPK-02', 100, 0);
  const r = run('r', 'S-001', 'a', 'b');
  const project = { devices: [a, b], cableRuns: [r], cableTypes };

  it('gives copies new ids, the next tags and labels, on the target sheet', () => {
    const items: Items = {
      devices: [a, b],
      markups: [cloud],
      cableRuns: [r],
      measurements: [length],
      blocks: [],
      connections: [],
      frames: [],
    };
    const out = copyItems(items, project, 's2', { x: 10, y: 5 }, () => 'SPK');
    expect(out.devices.map((d) => d.tag)).toEqual(['SPK-03', 'SPK-04']);
    expect(out.devices.every((d) => d.sheetId === 's2')).toBe(true);
    expect(out.devices[0].position).toEqual({ x: 10, y: 5 });
    expect(out.devices[0].id).not.toBe('a');
    expect(out.cableRuns[0].label).toBe('S-002');
    expect(out.markups[0]).toMatchObject({ sheetId: 's2', rect: { x: 10, y: 5 } });
    expect(out.measurements[0].points[0]).toEqual({ x: 10, y: 55 });
    expect(out.measurements[0].id).not.toBe('l1');
  });

  it('attaches a copied run to the copied devices', () => {
    const out = copyItems(
      {
        devices: [a, b],
        markups: [],
        cableRuns: [r],
        measurements: [],
        blocks: [],
        connections: [],
        frames: [],
      },
      project,
      's1',
      { x: 0, y: 0 },
      () => 'SPK',
    );
    expect(out.cableRuns[0].fromDeviceId).toBe(out.devices[0].id);
    expect(out.cableRuns[0].toDeviceId).toBe(out.devices[1].id);
  });

  it('leaves a run end free when its device was not copied', () => {
    const out = copyItems(
      {
        devices: [a],
        markups: [],
        cableRuns: [r],
        measurements: [],
        blocks: [],
        connections: [],
        frames: [],
      },
      project,
      's1',
      { x: 0, y: 0 },
      () => 'SPK',
    );
    expect(out.cableRuns[0].fromDeviceId).toBe(out.devices[0].id);
    expect(out.cableRuns[0].toDeviceId).toBeNull();
  });

  it('numbers several copied runs one after another', () => {
    const r2 = run('r2', 'S-007', null, null);
    const out = copyItems(
      {
        devices: [],
        markups: [],
        cableRuns: [r, r2],
        measurements: [],
        blocks: [],
        connections: [],
        frames: [],
      },
      { ...project, cableRuns: [r, r2] },
      's1',
      { x: 0, y: 0 },
      () => 'SPK',
    );
    expect(out.cableRuns.map((x) => x.label)).toEqual(['S-008', 'S-009']);
  });
});

describe('translateItems', () => {
  it('moves everything, and pins a run end to a device that stays put', () => {
    const a = device('a', 'SPK-01', 0, 0);
    const b = device('b', 'SPK-02', 100, 0);
    const r = run('r', 'S-001', 'a', 'b');
    const out = translateItems(
      {
        devices: [a],
        markups: [cloud],
        cableRuns: [r],
        measurements: [length],
        blocks: [],
        connections: [],
        frames: [],
      },
      5,
      7,
      [a, b],
    );
    expect(out.devices[0].position).toEqual({ x: 5, y: 7 });
    expect(out.cableRuns[0].points).toEqual([
      { x: 5, y: 7 },
      { x: 100, y: 0 },
    ]);
    expect(out.markups[0]).toMatchObject({ rect: { x: 5, y: 7 } });
    expect(out.measurements[0].points[1]).toEqual({ x: 65, y: 57 });
  });
});

describe('itemsCenter', () => {
  it('is the middle of the box around every placing point', () => {
    const a = device('a', 'SPK-01', 0, 0);
    expect(
      itemsCenter({
        devices: [a],
        markups: [cloud],
        cableRuns: [],
        measurements: [length],
        blocks: [],
        connections: [],
        frames: [],
      }),
    ).toEqual({ x: 30, y: 25 });
    expect(
      itemsCenter({
        devices: [],
        markups: [],
        cableRuns: [],
        measurements: [],
        blocks: [],
        connections: [],
        frames: [],
      }),
    ).toBeNull();
  });
});
