import { describe, expect, it } from 'vitest';
import { duplicateDevice, duplicateMarkup, nudgeOffset } from './duplicate';
import type { Device, Markup } from './types';

const device: Device = {
  id: 'a',
  symbolId: 'av.ceiling-speaker',
  trade: 'av',
  sheetId: 's1',
  position: { x: 100, y: 200 },
  rotation: 90,
  tag: 'SPK-03',
  attrs: { mount: 'C', tech: 'S', ref: '', tech2: '' },
  room: 'Living',
  system: 'Audio',
  productRef: null,
  manufacturer: 'Acme',
  model: 'X1',
  quantity: 2,
  laborHours: 1,
  notes: 'note',
  custom: { color: 'white' },
};

describe('duplicateDevice', () => {
  it('copies everything but the id, position and tag', () => {
    const copy = duplicateDevice(device, ['SPK-01', 'SPK-03', 'SPK-07', 'TV-01'], 'SPK', {
      x: 18,
      y: 18,
    });
    expect(copy.id).not.toBe(device.id);
    expect(copy.position).toEqual({ x: 118, y: 218 });
    expect(copy.tag).toBe('SPK-08');
    expect(copy).toMatchObject({
      symbolId: device.symbolId,
      rotation: 90,
      attrs: device.attrs,
      room: 'Living',
      system: 'Audio',
      quantity: 2,
      notes: 'note',
    });
  });

  it("doesn't share nested objects with the original", () => {
    const copy = duplicateDevice(device, [], 'SPK', { x: 0, y: 0 });
    copy.attrs.mount = 'W';
    copy.custom.color = 'black';
    expect(device.attrs.mount).toBe('C');
    expect(device.custom.color).toBe('white');
  });

  it('falls back to the symbol prefix when the tag was renamed by hand', () => {
    const copy = duplicateDevice({ ...device, tag: 'Living L' }, ['SPK-02'], 'SPK', {
      x: 0,
      y: 0,
    });
    expect(copy.tag).toBe('SPK-03');
  });
});

describe('duplicateMarkup', () => {
  it('shifts a copy with a new id', () => {
    const m: Markup = {
      id: 'm',
      sheetId: 's1',
      kind: 'cloud',
      style: { stroke: '#e03131', strokeWidth: 2, opacity: 1 },
      rect: { x: 10, y: 10, w: 50, h: 20 },
    };
    const copy = duplicateMarkup(m, { x: 12, y: 12 });
    expect(copy.id).not.toBe('m');
    expect(copy).toMatchObject({ kind: 'cloud', rect: { x: 22, y: 22, w: 50, h: 20 } });
    expect(copy.style).not.toBe(m.style);
  });
});

describe('nudgeOffset', () => {
  it('moves one screen pixel, or ten with Shift, at any zoom', () => {
    expect(nudgeOffset('ArrowRight', false, 2)).toEqual({ x: 0.5, y: 0 });
    expect(nudgeOffset('ArrowUp', true, 0.5)).toEqual({ x: 0, y: -20 });
    expect(nudgeOffset('a', false, 1)).toBeNull();
  });
});
