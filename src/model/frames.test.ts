import { beforeEach, describe, expect, it } from 'vitest';
import { useProjectStore } from '../store/projectStore';
import { NO_ITEMS } from './selection';
import { createProject, createSchematicSheet } from './factories';
import {
  batchLayout,
  FRAME,
  frameMembers,
  frameRect,
  framesAt,
  framesOnPage,
  inFrame,
  pickFrame,
  sharedName,
} from './frames';
import { migrateProject } from './migrations';
import { filterDevices, NO_FILTER } from './report';
import { BLOCK } from './schematic';
import type { Device, Project, SchematicBlock, SchematicFrame } from './types';

const dev = (id: string, room: string | null, rack: string | null = null): Device => ({
  id,
  symbolId: 'headend.amplifier',
  trade: 'av',
  sheetId: 'S',
  position: { x: 0, y: 0 },
  rotation: 0,
  tag: id.toUpperCase(),
  attrs: { mount: '', tech: '', ref: '', tech2: '' },
  room,
  rack,
  system: null,
  productRef: null,
  manufacturer: null,
  model: null,
  quantity: 1,
  laborHours: null,
  notes: '',
  custom: {},
});
const block = (
  id: string,
  deviceId: string,
  x: number,
  y: number,
  sheetId = 'S',
): SchematicBlock => ({
  id,
  sheetId,
  deviceId,
  position: { x, y },
});
const frame = (id: string, kind: 'room' | 'rack', name: string): SchematicFrame => ({
  id,
  sheetId: 'S',
  kind,
  name,
  position: { x: 500, y: 500 },
});

describe('frames', () => {
  const devices = [dev('a', 'Den', 'Rack 1'), dev('b', 'den '), dev('c', 'Kitchen')];
  const blocks = [
    block('A', 'a', 200, 200),
    block('B', 'b', 200, 300),
    block('C', 'c', 600, 200),
    block('X', 'a', 0, 0, 'other'),
  ];

  it('hold the boxes on their page whose device has their room (any case)', () => {
    expect(frameMembers(frame('f', 'room', 'Den'), blocks, devices).map((b) => b.id)).toEqual([
      'A',
      'B',
    ]);
    expect(frameMembers(frame('r', 'rack', 'rack 1'), blocks, devices).map((b) => b.id)).toEqual([
      'A',
    ]);
    expect(inFrame(dev('z', null), frame('f', 'room', 'Den'))).toBe(false);
  });

  it('wrap their boxes with room for the title, or sit at their spot while empty', () => {
    const f = frame('f', 'room', 'Den');
    const r = frameRect(f, frameMembers(f, blocks, devices));
    expect(r.x).toBe(200 - BLOCK.width / 2 - FRAME.pad);
    expect(r.y).toBe(200 - BLOCK.height / 2 - FRAME.pad - FRAME.title);
    expect(r.x + r.w).toBe(200 + BLOCK.width / 2 + FRAME.pad);
    expect(frameRect(f, [])).toEqual({ x: 500, y: 500, w: FRAME.emptyWidth, h: FRAME.emptyHeight });
    expect(frameRect(f, [], 2).w).toBe(FRAME.emptyWidth * 2);
  });

  it('are picked by their title or border, not their inside', () => {
    const p = { schematicFrames: [frame('f', 'room', 'Den')], schematicBlocks: blocks, devices };
    const on = framesOnPage(p, 'S');
    const r = on[0].rect;
    expect(pickFrame(on, { x: r.x + 40, y: r.y + 5 }, 3)?.id).toBe('f');
    expect(pickFrame(on, { x: r.x + 1, y: r.y + r.h / 2 }, 3)?.id).toBe('f');
    expect(pickFrame(on, { x: r.x + r.w / 2, y: r.y + r.h / 2 }, 3)).toBeNull();
    expect(framesAt(on, { x: r.x + r.w / 2, y: r.y + r.h / 2 }).map((f) => f.id)).toEqual(['f']);
  });

  it('suggest the room the devices share as a new frame’s name', () => {
    expect(sharedName([dev('a', 'Den'), dev('b', 'Den ')], 'room')).toBe('Den');
    expect(sharedName([dev('a', 'Den'), dev('b', 'Kitchen')], 'room')).toBe('');
  });

  it('lay a batch of boxes out in columns', () => {
    const spots = batchLayout(8, { x: 100, y: 100 }, 1, 6);
    expect(spots[5]).toEqual({ x: 100, y: 100 + 5 * (BLOCK.height + 18) });
    expect(spots[6]).toEqual({ x: 100 + BLOCK.width + 36, y: 100 });
  });
});

describe('racks', () => {
  it('filter the device list', () => {
    const p = {
      ...createProject('P'),
      devices: [dev('a', 'Den', 'Rack 1'), dev('b', 'Den')],
    } as Project;
    expect(filterDevices(p, { ...NO_FILTER, rack: 'Rack 1' }).map((d) => d.id)).toEqual(['a']);
    expect(filterDevices(p, { ...NO_FILTER, rack: '(none)' }).map((d) => d.id)).toEqual(['b']);
  });

  it('come to older projects as an empty frame list', () => {
    const old = { ...createProject('Old'), schemaVersion: 15 } as Record<string, unknown>;
    delete old.schematicFrames;
    old.sheets = [createSchematicSheet('S1')];
    expect(migrateProject(old).schematicFrames).toEqual([]);
  });
});

describe('frames in the project store', () => {
  const store = () => useProjectStore.getState();
  beforeEach(() => {
    store().newProjectFromPdf({ id: 'd', fileName: 'set.pdf', sha256: 'x', pageCount: 1 }, [
      { width: 100, height: 100 },
    ]);
    const page = store().addSchematicSheet()!;
    store().addItems({
      ...NO_ITEMS,
      devices: [dev('a', 'Den'), dev('b', 'Den'), dev('c', 'Kitchen')].map((d) => ({
        ...d,
        sheetId: page.id,
      })),
    });
  });

  it('put devices in a new frame with their boxes as one undo step', () => {
    const page = store().project!.sheets.find((s) => s.kind === 'schematic')!;
    store().putInFrame({
      deviceIds: ['a', 'c'],
      kind: 'rack',
      name: ' Rack 1 ',
      addBlocks: [block('A', 'a', 100, 100, page.id)],
      addFrame: { ...frame('f', 'rack', 'Rack 1'), sheetId: page.id },
    });
    const p = store().project!;
    expect(p.devices.filter((d) => d.rack === 'Rack 1').map((d) => d.id)).toEqual(['a', 'c']);
    expect(p.schematicFrames).toHaveLength(1);
    store().undo();
    expect(store().project!.schematicFrames).toHaveLength(0);
    expect(store().project!.devices.every((d) => !d.rack)).toBe(true);
  });

  it('rename the room on every device that had it', () => {
    const page = store().project!.sheets.find((s) => s.kind === 'schematic')!;
    store().addItems({ ...NO_ITEMS, frames: [{ ...frame('f', 'room', 'Den'), sheetId: page.id }] });
    store().renameFrame('f', 'Family Room');
    const rooms = store().project!.devices.map((d) => d.room);
    expect(rooms).toEqual(['Family Room', 'Family Room', 'Kitchen']);
    expect(store().project!.schematicFrames[0].name).toBe('Family Room');
  });
});

describe('v16 → v17', () => {
  it('adds a Power cable type, once', () => {
    const v16 = { ...createProject('Old'), schemaVersion: 16 } as unknown as Project;
    v16.cableTypes = v16.cableTypes.filter((t) => t.name !== 'Power');
    const p = migrateProject(v16);
    expect(p.cableTypes.filter((t) => t.name === 'Power')).toHaveLength(1);
    const again = migrateProject({ ...p, schemaVersion: 16 } as unknown as Project);
    expect(again.cableTypes.filter((t) => t.name === 'Power')).toHaveLength(1);
  });
});

describe('frames sharing boxes', () => {
  const devices = [
    { ...dev('a', 'Den'), rack: 'R1' },
    { ...dev('b', 'Kitchen'), rack: 'R1' },
  ];
  const blocks = [block('A', 'a', 100, 100), block('B', 'b', 400, 100)];
  it('a rack round a room steps out so both titles show', () => {
    const frames = [frame('r', 'rack', 'R1'), frame('d', 'room', 'Den')];
    const [rack, room] = framesOnPage(
      { schematicFrames: frames, schematicBlocks: blocks, devices },
      'S',
    );
    expect(rack.rect.y).toBeLessThan(room.rect.y - FRAME.title);
  });
  it('draws one frame per name', () => {
    const frames = [frame('f1', 'room', 'Den'), frame('f2', 'room', 'den')];
    expect(
      framesOnPage({ schematicFrames: frames, schematicBlocks: blocks, devices }, 'S'),
    ).toHaveLength(1);
  });
});
