import { describe, expect, it } from 'vitest';
import { blockRect } from './schematic';
import { flowLayout, tidyBoxes } from './tidy';
import type { Connection, Device, SchematicBlock, SchematicFrame } from './types';

const node = (id: string, y = 0) => ({ id, w: 100, h: 40, y });

describe('flowLayout', () => {
  it('puts each box one column right of what feeds it', () => {
    // STB → AVR → TV, AVR → SPK
    const at = flowLayout(
      [node('tv'), node('spk', 50), node('avr'), node('stb')],
      [
        ['stb', 'avr'],
        ['avr', 'tv'],
        ['avr', 'spk'],
      ],
      { x: 50, y: 20 },
    );
    expect(at.get('stb')!.x).toBe(0);
    expect(at.get('avr')!.x).toBe(150);
    expect(at.get('tv')!.x).toBe(300);
    expect(at.get('spk')!.x).toBe(300);
    expect(at.get('tv')!.y).not.toBe(at.get('spk')!.y);
  });
  it('survives a loop', () => {
    const at = flowLayout(
      [node('a'), node('b')],
      [
        ['a', 'b'],
        ['b', 'a'],
      ],
      { x: 50, y: 20 },
    );
    expect(at.get('a')!.x).not.toBe(at.get('b')!.x);
  });
  it('orders a column to sit level with what feeds it (no crossing)', () => {
    // s1 (top) feeds t1, s2 (bottom) feeds t2; t2 starts above t1.
    const at = flowLayout(
      [node('s1', 0), node('s2', 100), node('t2', 0), node('t1', 100)],
      [
        ['s1', 't1'],
        ['s2', 't2'],
      ],
      { x: 50, y: 20 },
    );
    expect(at.get('t1')!.y).toBeLessThan(at.get('t2')!.y);
  });
});

const dev = (id: string, rack: string | null = null): Device => ({
  id,
  symbolId: 'headend.av-receiver',
  trade: 'av',
  sheetId: 'p',
  position: { x: 0, y: 0 },
  rotation: 0,
  tag: id.toUpperCase(),
  attrs: { mount: '', tech: '', ref: '', tech2: '' },
  room: null,
  system: null,
  rack,
  productRef: null,
  manufacturer: null,
  model: null,
  quantity: 1,
  laborHours: null,
  notes: '',
  custom: {},
});
const box = (id: string, x: number, y: number): SchematicBlock => ({
  id,
  sheetId: 'p',
  deviceId: id,
  position: { x, y },
});
const line = (a: string, b: string): Connection => ({
  id: `${a}-${b}`,
  sheetId: 'p',
  fromBlockId: a,
  toBlockId: b,
  cableTypeId: 't',
  label: '',
  notes: '',
});

describe('tidyBoxes', () => {
  const blocks = [box('tv', 300, 300), box('avr', 600, 100), box('stb', 900, 500)];
  const p = {
    schematicBlocks: blocks,
    connections: [line('stb', 'avr'), line('avr', 'tv')],
    devices: [dev('tv'), dev('avr', 'R1'), dev('stb', 'R1')],
    schematicFrames: [] as SchematicFrame[],
  };
  it('starts where the boxes were and runs left to right', () => {
    const c = tidyBoxes(p, 'p', ['tv', 'avr', 'stb']);
    expect(c.get('stb')!.x).toBeLessThan(c.get('avr')!.x);
    expect(c.get('avr')!.x).toBeLessThan(c.get('tv')!.x);
    const left = Math.min(
      ...[...c].map(([id, at]) => blockRect({ ...box(id, 0, 0), position: at }).x),
    );
    expect(left).toBeCloseTo(Math.min(...blocks.map((b) => blockRect(b).x)));
  });
  it('keeps a frame in one piece, with its boxes inside', () => {
    const frame: SchematicFrame = {
      id: 'f',
      sheetId: 'p',
      kind: 'rack',
      name: 'R1',
      position: { x: 0, y: 0 },
    };
    const c = tidyBoxes({ ...p, schematicFrames: [frame] }, 'p', ['tv', 'avr', 'stb'], 1, true);
    // The rack's two boxes sit side by side (stb feeds avr), and the TV is right of the rack.
    expect(c.get('stb')!.x).toBeLessThan(c.get('avr')!.x);
    expect(c.get('tv')!.x).toBeGreaterThan(c.get('avr')!.x + 100);
  });
});

describe('tidy fits the page', () => {
  const area = { x: 36, y: 36, w: 1152, h: 588 };
  const many = (n: number) => Array.from({ length: n }, (_, i) => box(`b${i}`, 100, 100 + i * 10));
  const devs = (bs: SchematicBlock[]) => bs.map((b) => dev(b.deviceId));
  const inside = (c: Map<string, { x: number; y: number }>) =>
    [...c].every(([id, at]) => {
      const r = blockRect({ ...box(id, 0, 0), position: at });
      return (
        r.x >= area.x - 0.5 &&
        r.x + r.w <= area.x + area.w + 0.5 &&
        r.y >= area.y - 0.5 &&
        r.y + r.h <= area.y + area.h + 0.5
      );
    });
  it('wraps a long chain into bands', () => {
    const bs = many(12);
    const lines = bs.slice(1).map((b, i) => line(bs[i].id, b.id));
    const c = tidyBoxes(
      { schematicBlocks: bs, connections: lines, devices: devs(bs), schematicFrames: [] },
      'p',
      bs.map((b) => b.id),
      1,
      false,
      area,
    );
    expect(inside(c)).toBe(true);
  });
  it('splits a tall column', () => {
    const bs = many(20);
    const lines = bs.slice(1).map((b) => line(bs[0].id, b.id));
    const c = tidyBoxes(
      { schematicBlocks: bs, connections: lines, devices: devs(bs), schematicFrames: [] },
      'p',
      bs.map((b) => b.id),
      1,
      false,
      area,
    );
    expect(inside(c)).toBe(true);
  });
});
