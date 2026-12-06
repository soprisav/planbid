import { describe, expect, it } from 'vitest';
import {
  blockOps,
  sheetHasMarkup,
  sheetOps,
  type DrawOp,
  type MeasureText,
} from '../export/drawList';
import { hasLegendContent } from '../export/legendPage';
import { getSymbol } from '../symbols/library';
import { createProject, createSchematicSheet } from './factories';
import { migrateProject } from './migrations';
import {
  alsoOnText,
  BLOCK,
  blockLines,
  devicesShownOn,
  fitText,
  nextSchematicName,
  pickBlock,
  reconcileSchematic,
} from './schematic';
import { copyItems, NO_ITEMS, translateItems } from './selection';
import type { Device, Project, SchematicBlock, Sheet } from './types';

const measure: MeasureText = (t, size) => t.length * size * 0.5;
const texts = (ops: DrawOp[]) => ops.flatMap((o) => (o.kind === 'text' ? [o.text] : []));

function planSheet(id = 'plan'): Sheet {
  return {
    id,
    documentId: 'doc',
    pageIndex: 0,
    name: 'A-101',
    autoNamed: false,
    number: null,
    title: null,
    tags: [],
    analyzed: true,
    width: 2592,
    height: 1728,
    scale: null,
  };
}

function schematic(id: string, name = id): Sheet {
  return { ...createSchematicSheet(name), id };
}

function device(id: string, sheetId: string, over: Partial<Device> = {}): Device {
  return {
    id,
    symbolId: 'av.display',
    trade: 'av',
    sheetId,
    position: { x: 10, y: 10 },
    rotation: 0,
    tag: id.toUpperCase(),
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
    ...over,
  };
}

function block(id: string, sheetId: string, deviceId: string, x = 300, y = 200): SchematicBlock {
  return { id, sheetId, deviceId, position: { x, y } };
}

/** A plan with a TV, two schematic pages, a control processor on page A shown on both. */
function project(): Project {
  const p = createProject('House');
  p.sheets = [planSheet(), schematic('A', 'Video'), schematic('B', 'Control')];
  p.devices = [
    device('tv', 'plan'),
    device('cp', 'A', { symbolId: 'headend.control-processor', tag: 'CP-01' }),
  ];
  p.schematicBlocks = [block('b1', 'A', 'tv'), block('b2', 'A', 'cp'), block('b3', 'B', 'cp')];
  return p;
}

describe('schematic pages', () => {
  it('are blank 11x17 pages with no PDF behind them', () => {
    const s = createSchematicSheet('Schematic 1');
    expect(s).toMatchObject({ kind: 'schematic', documentId: '', width: 1224, height: 792 });
    expect(nextSchematicName([s, { ...s, name: 'Schematic 3' }])).toBe('Schematic 2');
  });

  it('upgrade older projects with an empty block list', () => {
    const old = { ...createProject('Old'), schemaVersion: 11 } as Record<string, unknown>;
    delete old.schematicBlocks;
    expect(migrateProject(old).schematicBlocks).toEqual([]);
  });
});

describe('pickBlock', () => {
  it('finds the top-most box under a point, with grab room', () => {
    const blocks = [block('a', 'A', 'tv', 100, 100), block('b', 'A', 'cp', 120, 100)];
    expect(pickBlock(blocks, { x: 110, y: 100 }, 0)?.id).toBe('b');
    expect(pickBlock(blocks, { x: 100 - BLOCK.width / 2 - 3, y: 100 }, 4)?.id).toBe('a');
    expect(pickBlock(blocks, { x: 100, y: 100 + BLOCK.height }, 2)).toBeNull();
  });
});

describe('blockLines and fitText', () => {
  it('shows the product when known, else the symbol name, and the room', () => {
    const d = device('tv', 'plan', { tag: 'TV-01', size: 85, room: 'Den' });
    expect(blockLines(d, 'Display / TV')).toEqual({
      tag: 'TV-01 · 85"',
      what: 'Display / TV',
      room: 'Den',
    });
    expect(blockLines({ ...d, manufacturer: 'Sony', model: 'XR-85' }, 'x').what).toBe('Sony XR-85');
  });

  it('shortens text with an ellipsis to fit', () => {
    const w = (t: string) => t.length;
    expect(fitText('short', 10, w)).toBe('short');
    expect(fitText('a long name here', 8, w)).toBe('a long…');
  });
});

describe('alsoOnText', () => {
  it('flags a device shown more than once', () => {
    const p = project();
    const [b1, b2, b3] = p.schematicBlocks;
    expect(alsoOnText(b1, p.schematicBlocks, p.sheets)).toBeNull();
    expect(alsoOnText(b2, p.schematicBlocks, p.sheets)).toBe('Also on Control');
    expect(alsoOnText(b3, p.schematicBlocks, p.sheets)).toBe('Also on Video');
    const twice = [...p.schematicBlocks, block('b4', 'A', 'tv')];
    expect(alsoOnText(b1, twice, p.sheets)).toBe('Also on this page');
  });
});

describe('reconcileSchematic', () => {
  it('changes nothing when all is consistent', () => {
    const p = project();
    expect(reconcileSchematic(p)).toBe(p);
  });

  it('keeps a plan device when its box goes', () => {
    const p = project();
    const out = reconcileSchematic({ ...p, schematicBlocks: p.schematicBlocks.slice(1) });
    expect(out.devices.map((d) => d.id)).toEqual(['tv', 'cp']);
  });

  it('moves head-end gear home to another page that shows it', () => {
    const p = project();
    const out = reconcileSchematic({
      ...p,
      schematicBlocks: p.schematicBlocks.filter((b) => b.id !== 'b2'),
    });
    expect(out.devices.find((d) => d.id === 'cp')?.sheetId).toBe('B');
  });

  it('deletes head-end gear with its last box', () => {
    const p = project();
    const out = reconcileSchematic({ ...p, schematicBlocks: [p.schematicBlocks[0]] });
    expect(out.devices.map((d) => d.id)).toEqual(['tv']);
  });

  it('drops boxes of deleted devices and deleted pages', () => {
    const p = project();
    const noTv = reconcileSchematic({ ...p, devices: p.devices.filter((d) => d.id !== 'tv') });
    expect(noTv.schematicBlocks.map((b) => b.id)).toEqual(['b2', 'b3']);
    const noA = reconcileSchematic({ ...p, sheets: p.sheets.filter((s) => s.id !== 'A') });
    expect(noA.schematicBlocks.map((b) => b.id)).toEqual(['b3']);
    expect(noA.devices.find((d) => d.id === 'cp')?.sheetId).toBe('B');
  });
});

describe('devicesShownOn', () => {
  it('counts symbols placed on a sheet and devices shown there as boxes, once each', () => {
    const p = project();
    expect(devicesShownOn(p, ['A']).map((d) => d.id)).toEqual(['tv', 'cp']);
    expect(devicesShownOn(p, ['B']).map((d) => d.id)).toEqual(['cp']);
    expect(devicesShownOn(p, ['plan', 'A']).map((d) => d.id)).toEqual(['tv', 'cp']);
  });
});

describe('copying and moving boxes', () => {
  it('moves boxes with a group', () => {
    const p = project();
    const out = translateItems({ ...NO_ITEMS, blocks: [p.schematicBlocks[0]] }, 5, -5, p.devices);
    expect(out.blocks[0].position).toEqual({ x: 305, y: 195 });
  });

  it('copies a plan device box as another box of the same device', () => {
    const p = project();
    const out = copyItems(
      { ...NO_ITEMS, blocks: [p.schematicBlocks[0]] },
      p,
      'B',
      { x: 0, y: 60 },
      () => 'TV',
      (d) => d.sheetId === 'A' || d.sheetId === 'B',
    );
    expect(out.devices).toEqual([]);
    expect(out.blocks[0]).toMatchObject({
      sheetId: 'B',
      deviceId: 'tv',
      position: { x: 300, y: 260 },
    });
    expect(out.blocks[0].id).not.toBe('b1');
  });

  it('copies head-end gear as new gear with the next tag', () => {
    const p = project();
    const out = copyItems(
      { ...NO_ITEMS, blocks: [p.schematicBlocks[1], p.schematicBlocks[2]] },
      p,
      'A',
      { x: 0, y: 60 },
      () => 'CP',
      (d) => d.sheetId === 'A' || d.sheetId === 'B',
    );
    // Two boxes of the same gear copy to one new device.
    expect(out.devices.map((d) => d.tag)).toEqual(['CP-02']);
    expect(out.devices[0].sheetId).toBe('A');
    expect(out.blocks.map((b) => b.deviceId)).toEqual([out.devices[0].id, out.devices[0].id]);
  });
});

describe('drawing schematic pages', () => {
  it('draws a box with the tag, what it is, the room and the "also on" note', () => {
    const d = device('tv', 'plan', { tag: 'TV-01', room: 'Family Room' });
    const ops = blockOps(
      block('b', 'A', 'tv'),
      d,
      getSymbol('av.display'),
      measure,
      'Also on Control',
    );
    expect(texts(ops)).toEqual(['TV-01', 'Display / TV', 'Family Room', 'Also on Control']);
    const note = ops.find((o) => o.kind === 'text' && o.text === 'Also on Control');
    expect(note).toMatchObject({ color: '#bf5700' });
  });

  it('draws the frame, title and boxes, never the head-end symbols themselves', () => {
    const p = project();
    const A = p.sheets[1];
    const ops = sheetOps(p, A, getSymbol, measure);
    const t = texts(ops);
    expect(t).toContain('Video');
    expect(t).toContain('House');
    expect(t).toContain('NOT TO SCALE');
    expect(t).toContain('CP-01');
    expect(t).toContain('Also on Control');
    expect(t.filter((x) => x === 'CP-01')).toHaveLength(1);
  });

  it('counts as marked up, and feeds the legend, once it has boxes', () => {
    const p = project();
    expect(sheetHasMarkup(p, 'A')).toBe(true);
    expect(sheetHasMarkup({ ...p, schematicBlocks: [], devices: [p.devices[0]] }, 'A')).toBe(false);
    // The TV lives on the plan, but a schematic-only export still lists it.
    expect(
      hasLegendContent({ ...p, devices: [p.devices[0]], schematicBlocks: [p.schematicBlocks[0]] }, [
        'A',
      ]),
    ).toBe(true);
  });
});
