import { describe, expect, it } from 'vitest';
import { createCableRun, createProject, createSchematicSheet } from '../model/factories';
import type { Connection, Device, Project } from '../model/types';
import { cableKeyOps, cableKeyRect, titleBoxRect, type DrawOp, type MeasureText } from './drawList';
import { endPagesNote } from './legendPage';
import { cableSchedulePages, hasScheduleContent } from './schedulePage';

const measure: MeasureText = (t, size) => t.length * size * 0.5;
const texts = (ops: DrawOp[]) => ops.flatMap((o) => (o.kind === 'text' ? [o.text] : []));

function device(id: string, tag: string, sheetId: string): Device {
  return {
    id,
    symbolId: 'headend.av-receiver',
    trade: 'av',
    sheetId,
    position: { x: 0, y: 0 },
    rotation: 0,
    tag,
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
  };
}

/** A schematic page with two boxes and `n` HDMI lines between them. */
function project(n = 2): Project {
  const p = createProject('Demo');
  const page = { ...createSchematicSheet('Schematic 1'), id: 'sch' };
  p.sheets = [page];
  p.devices = [device('a', 'AVR-01', 'sch'), device('b', 'TV-01', 'sch')];
  p.schematicBlocks = [
    { id: 'A', sheetId: 'sch', deviceId: 'a', position: { x: 200, y: 200 } },
    { id: 'B', sheetId: 'sch', deviceId: 'b', position: { x: 500, y: 200 } },
  ];
  const hdmi = p.cableTypes.find((t) => t.name === 'HDMI')!;
  p.connections = Array.from({ length: n }, (_, i): Connection => ({
    id: `c${i}`,
    sheetId: 'sch',
    fromBlockId: 'A',
    toBlockId: 'B',
    cableTypeId: hdmi.id,
    label: `V-${String(i + 1).padStart(3, '0')}`,
    fromPort: 'HDMI Out 1',
    toPort: 'HDMI 1',
    notes: '',
  }));
  return p;
}

const lookup = () => undefined;

describe('cable key', () => {
  it('lists each cable type used on the page, once, above the title box', () => {
    const p = project();
    const page = p.sheets[0];
    const ops = cableKeyOps(page, p, measure);
    expect(texts(ops)).toEqual([
      'CABLES',
      'HDMI',
      `${p.cableTypes.find((t) => t.name === 'HDMI')!.labelPrefix}-001…`,
    ]);
    const key = cableKeyRect(page, 1);
    const title = titleBoxRect(page);
    expect(key.x).toBe(title.x);
    expect(key.y + key.h).toBeLessThan(title.y);
  });
  it('draws nothing on a page without lines', () => {
    const p = project(0);
    expect(cableKeyOps(p.sheets[0], p, measure)).toEqual([]);
  });
});

describe('cable schedule', () => {
  it('has a row per connection with its ports', () => {
    const p = project();
    const pages = cableSchedulePages({
      project: p,
      sheetIds: ['sch'],
      lookup,
      measure,
      dateText: 'Dec 6, 2026',
    });
    expect(pages).toHaveLength(1);
    const t = texts(pages[0].ops);
    expect(t).toContain('Schematic connections');
    expect(t.filter((x) => x === 'HDMI Out 1')).toHaveLength(2);
    expect(t).toContain('V-002');
    expect(t).not.toContain('Cable runs on the plans');
  });
  it('flows a long list onto more pages and repeats the heads', () => {
    const p = project(120);
    const pages = cableSchedulePages({
      project: p,
      sheetIds: ['sch'],
      lookup,
      measure,
      dateText: '',
    });
    expect(pages.length).toBeGreaterThan(1);
    expect(texts(pages[1].ops)).toContain('Schematic connections (continued)');
    const labels = pages.flatMap((pg) => texts(pg.ops)).filter((x) => /^V-\d+$/.test(x));
    expect(labels).toHaveLength(120);
  });
  it('lists plan cable runs with their length', () => {
    const p = project(0);
    p.sheets.push({
      ...p.sheets[0],
      id: 'plan',
      kind: undefined,
      name: 'A-101',
      scale: { realInchesPerPoint: 1, source: 'preset', label: '' },
    });
    const cat6 = p.cableTypes.find((t) => t.name.startsWith('Cat6'))!;
    p.cableRuns = [
      createCableRun(
        'plan',
        cat6,
        [
          { x: 0, y: 0 },
          { x: 120, y: 0 },
        ],
        'D-001',
        p.settings,
      ),
    ];
    expect(hasScheduleContent(p, ['plan'])).toBe(true);
    expect(hasScheduleContent(p, ['sch'])).toBe(false);
    const t = texts(
      cableSchedulePages({ project: p, sheetIds: ['plan'], lookup, measure, dateText: '' })[0].ops,
    );
    expect(t).toContain('Cable runs on the plans');
    expect(t).toContain('D-001');
    expect(t).toContain('A-101');
  });
  it('names the end pages in the corner note', () => {
    expect(endPagesNote({ legend: true, summary: false, schedule: true })).toBe(
      'Symbol legend and cable schedule: see last pages',
    );
    expect(endPagesNote({ legend: false, summary: false, schedule: true })).toBe(
      'Cable schedule: see last pages',
    );
  });
});
