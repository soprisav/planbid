import { describe, expect, it } from 'vitest';
import {
  connectionOps,
  connectionsOps,
  scaleOps,
  sheetOps,
  type DrawOp,
  type MeasureText,
} from '../export/drawList';
import { getSymbol } from '../symbols/library';
import { nextCableLabel } from './cable';
import {
  connectionLabelPoint,
  offsetThrough,
  pickConnection,
  routeConnections,
  connectionsOnPage,
  pageConnections,
  pickFlag,
} from './connection';
import { createProject, createSchematicSheet } from './factories';
import { migrateProject } from './migrations';
import { connectionList, filterConnections, NO_FILTER } from './report';
import { BLOCK, blockRect, reconcileSchematic } from './schematic';
import { copyItems, NO_ITEMS } from './selection';
import type { Connection, Device, Project, SchematicBlock } from './types';

const measure: MeasureText = (t, size) => t.length * size * 0.5;
const W = BLOCK.width;
const H = BLOCK.height;

function block(id: string, x: number, y: number, deviceId = id): SchematicBlock {
  return { id, sheetId: 'S', deviceId, position: { x, y } };
}

function conn(id: string, from: string, to: string, over: Partial<Connection> = {}): Connection {
  return {
    id,
    sheetId: 'S',
    fromBlockId: from,
    toBlockId: to,
    cableTypeId: 'hdmi',
    label: 'V-001',
    notes: '',
    ...over,
  };
}

describe('routeConnections', () => {
  it('runs straight between boxes side by side at the same height', () => {
    const r = routeConnections([conn('c', 'a', 'b')], [block('a', 100, 100), block('b', 400, 100)]);
    expect(r.get('c')).toEqual([
      { x: 100 + W / 2, y: 100 },
      { x: 400 - W / 2, y: 100 },
    ]);
  });

  it('elbows between boxes at different heights, turning halfway', () => {
    const r = routeConnections([conn('c', 'a', 'b')], [block('a', 100, 100), block('b', 400, 300)]);
    const s = 100 + W / 2;
    const e = 400 - W / 2;
    const mid = (s + e) / 2;
    expect(r.get('c')).toEqual([
      { x: s, y: 100 },
      { x: mid, y: 100 },
      { x: mid, y: 300 },
      { x: e, y: 300 },
    ]);
  });

  it('leaves through the bottom when boxes are stacked', () => {
    const r = routeConnections([conn('c', 'a', 'b')], [block('a', 100, 100), block('b', 120, 300)]);
    const path = r.get('c')!;
    expect(path[0]).toEqual({ x: 100, y: 100 + H / 2 });
    expect(path[path.length - 1]).toEqual({ x: 120, y: 300 - H / 2 });
  });

  it('spreads lines on the same side, ordered by where they go, so they do not cross', () => {
    const blocks = [block('src', 100, 300), block('up', 400, 100), block('down', 400, 500)];
    const r = routeConnections([conn('d', 'src', 'down'), conn('u', 'src', 'up')], blocks);
    const top = 300 - H / 2;
    expect(r.get('u')![0].y).toBeCloseTo(top + H / 3);
    expect(r.get('d')![0].y).toBeCloseTo(top + (2 * H) / 3);
  });

  it('skips lines whose box is missing, and moves the middle leg by the offset', () => {
    const blocks = [block('a', 100, 100), block('b', 400, 300)];
    const r = routeConnections(
      [conn('x', 'a', 'gone'), conn('c', 'a', 'b', { offset: 20 })],
      blocks,
    );
    expect(r.has('x')).toBe(false);
    const mid = (100 + W / 2 + 400 - W / 2) / 2 + 20;
    expect(r.get('c')![1].x).toBeCloseTo(mid);
  });

  it('keeps the middle leg clear of the boxes however far it is dragged', () => {
    const blocks = [block('a', 100, 100), block('b', 400, 300)];
    const r = routeConnections([conn('c', 'a', 'b', { offset: -1000 })], blocks);
    expect(r.get('c')![1].x).toBeGreaterThan(100 + W / 2);
  });
});

describe('routing around boxes', () => {
  const hits = (path: { x: number; y: number }[], b: SchematicBlock) => {
    const r = { x: b.position.x - W / 2, y: b.position.y - H / 2, w: W, h: H };
    for (let i = 0; i + 1 < path.length; i++) {
      const [p, q] = [path[i], path[i + 1]];
      const steps = 50;
      for (let t = 1; t < steps; t++) {
        const x = p.x + ((q.x - p.x) * t) / steps;
        const y = p.y + ((q.y - p.y) * t) / steps;
        if (x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h) return true;
      }
    }
    return false;
  };

  it('goes around a box in the way, with right angles only', () => {
    const wall = block('w', 400, 100);
    const r = routeConnections(
      [conn('c', 'a', 'b')],
      [block('a', 100, 100), wall, block('b', 700, 100)],
    );
    const path = r.get('c')!;
    expect(hits(path, wall)).toBe(false);
    expect(path[0]).toEqual({ x: 100 + W / 2, y: 100 });
    expect(path[path.length - 1]).toEqual({ x: 700 - W / 2, y: 100 });
    for (let i = 0; i + 1 < path.length; i++) {
      const [p, q] = [path[i], path[i + 1]];
      expect(p.x === q.x || p.y === q.y).toBe(true);
    }
  });

  it('keeps the plain line when nothing is in the way', () => {
    const r = routeConnections(
      [conn('c', 'a', 'b')],
      [block('a', 100, 100), block('w', 400, 300), block('b', 700, 100)],
    );
    expect(r.get('c')).toHaveLength(2);
  });

  it('never goes through either of its own boxes', () => {
    const blocks = [block('a', 100, 100), block('w', 300, 160), block('b', 500, 220)];
    const path = routeConnections([conn('c', 'a', 'b')], blocks).get('c')!;
    for (const b of blocks.slice(1, 2)) expect(hits(path, b)).toBe(false);
  });
});

describe('lines sharing a gap', () => {
  type P = { x: number; y: number };
  const crossings = (paths: P[][]) => {
    let n = 0;
    const segs = paths.map((p) => p.slice(0, -1).map((a, i) => [a, p[i + 1]] as const));
    for (let i = 0; i < segs.length; i++)
      for (let j = i + 1; j < segs.length; j++)
        for (const [a, b] of segs[i])
          for (const [c, d] of segs[j]) {
            const h = a.y === b.y ? [a, b] : c.y === d.y ? [c, d] : null;
            const v = a.x === b.x ? [a, b] : c.x === d.x ? [c, d] : null;
            if (!h || !v || h[0] === v[0]) continue;
            const [hx0, hx1] = [Math.min(h[0].x, h[1].x), Math.max(h[0].x, h[1].x)];
            const [vy0, vy1] = [Math.min(v[0].y, v[1].y), Math.max(v[0].y, v[1].y)];
            if (v[0].x > hx0 && v[0].x < hx1 && h[0].y > vy0 && h[0].y < vy1) n++;
          }
    return n;
  };

  it('gives a fan-out from one box its own lane per line, without crossings', () => {
    const blocks = [
      block('amp', 100, 300),
      block('s1', 500, 100),
      block('s2', 500, 200),
      block('s3', 500, 400),
      block('s4', 500, 500),
    ];
    const conns = ['s1', 's2', 's3', 's4'].map((t) => conn(t, 'amp', t));
    const r = routeConnections(conns, blocks);
    const middles = conns.map((c) => r.get(c.id)![1].x);
    // The two going up share a stretch of the gap, as do the two going down.
    expect(middles[0]).not.toBeCloseTo(middles[1]);
    expect(middles[2]).not.toBeCloseTo(middles[3]);
    expect(crossings(conns.map((c) => r.get(c.id)!))).toBe(0);
  });

  it('leaves a lone line on the middle of its gap', () => {
    const r = routeConnections([conn('c', 'a', 'b')], [block('a', 100, 100), block('b', 400, 300)]);
    expect(r.get('c')![1].x).toBeCloseTo((100 + W / 2 + 400 - W / 2) / 2);
  });
});

describe('box size per page', () => {
  it('routes from the edges of bigger boxes, keeping a bigger lead', () => {
    const blocks = [block('a', 100, 100), block('b', 600, 300)];
    const path = routeConnections([conn('c', 'a', 'b')], blocks, 2).get('c')!;
    expect(path[0]).toEqual({ x: 100 + W, y: 100 });
    expect(path[path.length - 1]).toEqual({ x: 600 - W, y: 300 });
  });

  it('grows a box drawing about its middle', () => {
    const ops = scaleOps(
      [
        {
          kind: 'text',
          text: 'x',
          at: { x: 110, y: 100 },
          size: 8,
          bold: false,
          color: '#000',
          align: 'left',
        },
      ],
      { x: 100, y: 100 },
      2,
    );
    expect(ops[0]).toMatchObject({ at: { x: 120, y: 100 }, size: 16 });
  });
});

describe('picking and dragging lines', () => {
  const blocks = [block('a', 100, 100), block('b', 400, 300)];
  const c = conn('c', 'a', 'b');
  const routes = routeConnections([c], blocks);
  const path = routes.get('c')!;

  it('picks a line near the pointer', () => {
    expect(pickConnection([c], routes, { x: path[1].x + 2, y: 200 }, 3)?.id).toBe('c');
    expect(pickConnection([c], routes, { x: path[1].x + 10, y: 200 }, 3)).toBeNull();
  });

  it('turns a drag of the middle leg into an offset', () => {
    expect(offsetThrough(path, { x: path[1].x + 25, y: 200 })).toBeCloseTo(25);
    expect(offsetThrough(path.slice(0, 2), { x: 0, y: 0 })).toBeNull();
  });

  it('puts the label in the middle of the middle leg', () => {
    expect(connectionLabelPoint(path)).toEqual({ x: path[1].x, y: 200 });
  });
});

function project(): Project {
  const p = createProject('House');
  p.sheets = [{ ...createSchematicSheet('Video'), id: 'S' }];
  const dev = (id: string, tag: string, symbolId: string, room: string | null): Device => ({
    id,
    symbolId,
    trade: 'av',
    sheetId: 'S',
    position: { x: 0, y: 0 },
    rotation: 0,
    tag,
    attrs: { mount: '', tech: '', ref: '', tech2: '' },
    room,
    system: null,
    productRef: null,
    manufacturer: null,
    model: null,
    quantity: 1,
    laborHours: null,
    notes: '',
    custom: {},
  });
  p.devices = [
    dev('stb', 'STB-01', 'headend.cable-box', 'Rack'),
    dev('tv', 'TV-01', 'av.display', 'Den'),
  ];
  p.schematicBlocks = [block('a', 100, 100, 'stb'), block('b', 400, 300, 'tv')];
  p.cableTypes = [
    { id: 'hdmi', name: 'HDMI', labelPrefix: 'V', color: '#0c8599', productRef: null },
  ];
  p.connections = [conn('c', 'a', 'b', { fromPort: 'HDMI Out' })];
  return p;
}

describe('connections in the project', () => {
  it('gain an IR emitter cable type when upgraded, once', () => {
    const v13 = { ...createProject('Old'), schemaVersion: 13 } as unknown as Project;
    v13.cableTypes = v13.cableTypes.filter((t) => t.labelPrefix !== 'IR');
    const up = migrateProject(v13);
    expect(up.cableTypes.filter((t) => t.labelPrefix === 'IR')).toHaveLength(1);
    expect(migrateProject({ ...up, schemaVersion: 13 }).cableTypes).toHaveLength(
      up.cableTypes.length,
    );
  });

  it('rename the old default "HDMI / HDBaseT" cable to "HDMI", leaving renamed ones', () => {
    const v14 = { ...createProject('Old'), schemaVersion: 14 } as unknown as Project;
    v14.cableTypes = [
      { ...v14.cableTypes[0], name: 'HDMI / HDBaseT' },
      { ...v14.cableTypes[1], name: 'HDMI / HDBaseT 4K' },
    ];
    // (v17 then adds Power.)
    expect(migrateProject(v14).cableTypes.map((t) => t.name)).toEqual([
      'HDMI',
      'HDMI / HDBaseT 4K',
      'Power',
    ]);
  });

  it('upgrade older projects with an empty list', () => {
    const old = { ...createProject('Old'), schemaVersion: 12 } as Record<string, unknown>;
    delete old.connections;
    expect(migrateProject(old).connections).toEqual([]);
  });

  it('go with either of their boxes', () => {
    const p = project();
    const out = reconcileSchematic({ ...p, schematicBlocks: [p.schematicBlocks[0]] });
    expect(out.connections).toEqual([]);
  });

  it('share label numbering with plan cable runs', () => {
    const p = project();
    expect(nextCableLabel(p.cableTypes[0], [...p.cableRuns, ...p.connections])).toBe('V-002');
  });

  it('are copied when both boxes are, with the next label', () => {
    const p = project();
    const out = copyItems(
      { ...NO_ITEMS, blocks: p.schematicBlocks, connections: p.connections },
      p,
      'S',
      { x: 0, y: 100 },
      () => 'X',
    );
    expect(out.connections).toHaveLength(1);
    expect(out.connections[0]).toMatchObject({
      fromBlockId: out.blocks[0].id,
      toBlockId: out.blocks[1].id,
      label: 'V-002',
    });
    const alone = copyItems(
      { ...NO_ITEMS, blocks: [p.schematicBlocks[0]], connections: p.connections },
      p,
      'S',
      { x: 0, y: 100 },
      () => 'X',
    );
    expect(alone.connections).toEqual([]);
  });

  it('list with both ends in the takeoff, and filter by either end’s room', () => {
    const p = project();
    const lookup = (id: string) => {
      const s = getSymbol(id);
      return s ? { def: s, techOptions: s.techOptions } : undefined;
    };
    const t = connectionList(p, p.connections, lookup);
    expect(t.rows[0]).toEqual([
      'V-001',
      'HDMI',
      'STB-01',
      'Cable / satellite box',
      'HDMI Out',
      'TV-01',
      'Display / TV',
      '',
      'Video',
      '',
    ]);
    expect(filterConnections(p, { ...NO_FILTER, room: 'Den' })).toHaveLength(1);
    expect(filterConnections(p, { ...NO_FILTER, room: 'Kitchen' })).toHaveLength(0);
  });
});

describe('drawing connections', () => {
  const texts = (ops: DrawOp[]) => ops.flatMap((o) => (o.kind === 'text' ? [o.text] : []));

  it('draws the line, an arrowhead at the "to" end and the label', () => {
    const path = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];
    const ops = connectionOps(path, { color: '#0c8599' }, 'V-001', measure);
    expect(texts(ops)).toEqual(['V-001']);
    const head = ops[1];
    expect(head.kind === 'path' && head.fill).toBe('#0c8599');
  });

  it('writes port names beside each end, past the arrowhead at the far end', () => {
    const path = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];
    const ops = connectionOps(path, undefined, '', measure, 1, { from: 'IR 1', to: 'IR In' });
    const at = (t: string) => ops.find((o) => o.kind === 'text' && o.text === t);
    expect(at('IR 1')).toMatchObject({ align: 'left', at: { x: 2 } });
    expect(at('IR In')).toMatchObject({ align: 'right' });
    const inX = (at('IR In') as { at: { x: number } }).at.x;
    expect(inX).toBeLessThan(100 - 7);
  });

  it('slides labels apart when lines run side by side', () => {
    const p = project();
    p.schematicBlocks.push(block('w', 250, 200, 'tv'));
    p.connections = [
      conn('c1', 'a', 'b', { label: 'V-001' }),
      conn('c2', 'a', 'b', { label: 'V-002' }),
    ];
    const ops = connectionsOps(p, 'S', measure);
    const at = (t: string) =>
      (ops.find((o) => o.kind === 'text' && o.text === t) as { at: { x: number; y: number } }).at;
    const [a, b] = [at('V-001'), at('V-002')];
    expect(Math.abs(a.x - b.x) > 20 || Math.abs(a.y - b.y) > 9).toBe(true);
  });

  it('draws lines under the boxes on a schematic page', () => {
    const p = project();
    const ops = sheetOps(p, p.sheets[0], getSymbol, measure);
    const t = texts(ops);
    expect(t.indexOf('V-001')).toBeGreaterThan(-1);
    expect(t.indexOf('V-001')).toBeLessThan(t.indexOf('STB-01'));
  });
});

describe('lines that continue on another page', () => {
  const blocks: SchematicBlock[] = [
    { id: 'A', sheetId: 'p1', deviceId: 'a', position: { x: 200, y: 200 } },
    { id: 'B', sheetId: 'p2', deviceId: 'b', position: { x: 400, y: 300 } },
    { id: 'C', sheetId: 'p1', deviceId: 'c', position: { x: 200, y: 400 } },
  ];
  const line = (id: string, from: string, to: string, label = id): Connection => ({
    id,
    sheetId: 'p1',
    fromBlockId: from,
    toBlockId: to,
    cableTypeId: 't',
    label,
    notes: '',
  });
  const p = { connections: [line('x', 'A', 'B'), line('y', 'A', 'C')], schematicBlocks: blocks };

  it('shows on both pages, with a flag where it leaves and where it arrives', () => {
    expect(connectionsOnPage(p, 'p1').map((c) => c.id)).toEqual(['x', 'y']);
    expect(connectionsOnPage(p, 'p2').map((c) => c.id)).toEqual(['x']);
    const one = pageConnections(p, 'p1');
    expect(one.flags).toHaveLength(1);
    const f = one.flags[0];
    expect(f.end).toBe('to');
    expect(f.far.id).toBe('B');
    // Leaving: the flag sits to the right of A, and the line runs into it.
    const a = blockRect(blocks[0]);
    expect(f.rect.x).toBeGreaterThan(a.x + a.w);
    const path = one.routes.get('x')!;
    expect(path[0].x).toBeCloseTo(a.x + a.w);
    expect(path[path.length - 1].x).toBeCloseTo(f.rect.x);

    const two = pageConnections(p, 'p2');
    expect(two.flags[0].end).toBe('from');
    // Arriving: the flag sits to the left of B, and the line runs out of it into B.
    const b = blockRect(blocks[1]);
    expect(two.flags[0].rect.x + two.flags[0].rect.w).toBeLessThan(b.x);
    const back = two.routes.get('x')!;
    expect(back[back.length - 1].x).toBeCloseTo(b.x);
  });

  it('stacks several flags on one box, and moves them past a box in the way', () => {
    const q = {
      connections: [
        line('x', 'A', 'B', 'V-001'),
        line('z', 'C', 'B', 'V-002'),
        line('w', 'A', 'B', 'V-003'),
      ],
      schematicBlocks: [
        ...blocks,
        // Right where A's flags would go.
        { id: 'D', sheetId: 'p1', deviceId: 'd', position: { x: 420, y: 200 } },
      ],
    };
    const flags = pageConnections(q, 'p1').flags.filter((f) => f.near.id === 'A');
    expect(flags).toHaveLength(2);
    expect(flags[0].rect.y).toBeLessThan(flags[1].rect.y);
    // Moved to A's left, clear of D.
    expect(flags[0].rect.x + flags[0].rect.w).toBeLessThan(blockRect(q.schematicBlocks[0]).x);
  });

  it('can be picked by its flag', () => {
    const { flags } = pageConnections(p, 'p1');
    const r = flags[0].rect;
    expect(pickFlag(flags, { x: r.x + 5, y: r.y + 5 })?.connection.id).toBe('x');
    expect(pickFlag(flags, { x: r.x - 5, y: r.y })).toBeNull();
  });
});

describe('off-page flags stay on the paper', () => {
  it('goes to the other side of a box at the right edge', () => {
    const blocks: SchematicBlock[] = [
      { id: 'A', sheetId: 'p1', deviceId: 'a', position: { x: 1224 - 90, y: 300 } },
      { id: 'B', sheetId: 'p2', deviceId: 'b', position: { x: 300, y: 300 } },
    ];
    const c: Connection = {
      id: 'x',
      sheetId: 'p1',
      fromBlockId: 'A',
      toBlockId: 'B',
      cableTypeId: 't',
      label: 'x',
      notes: '',
    };
    const { flags } = pageConnections(
      {
        connections: [c],
        schematicBlocks: blocks,
        sheets: [{ id: 'p1', width: 1224, height: 792 }],
      },
      'p1',
    );
    expect(flags[0].rect.x + flags[0].rect.w).toBeLessThanOrEqual(1224 - 18);
  });
});
