import { describe, expect, it } from 'vitest';
import { findPreset, presetToRealInchesPerPoint } from '../core/scale';
import { createMeasurement, createProject, createSheets, projectNameFromFile } from './factories';
import { measurementValue } from './measure';
import { SCHEMA_VERSION, type SheetScale } from './types';

describe('createProject', () => {
  it('creates an empty, current-schema project', () => {
    const p = createProject('Smith Residence', new Date('2026-01-02T03:04:05Z'));
    expect(p.schemaVersion).toBe(SCHEMA_VERSION);
    expect(p.name).toBe('Smith Residence');
    expect(p.createdAt).toBe('2026-01-02T03:04:05.000Z');
    expect(p.sheets).toEqual([]);
    expect(p.devices).toEqual([]);
    expect(p.settings.defaultSlackPercent).toBe(10);
  });
  it('gives each project a unique id', () => {
    expect(createProject('a').id).not.toBe(createProject('b').id);
  });
  it('is JSON round-trippable', () => {
    const p = createProject('x');
    expect(JSON.parse(JSON.stringify(p))).toEqual(p);
  });
});

describe('createSheets', () => {
  it('creates one sheet per page with default names and no scale', () => {
    const doc = { id: 'doc1', fileName: 'set.pdf', sha256: 'abc', pageCount: 2 };
    const sheets = createSheets(doc, [
      { width: 3456, height: 2592 },
      { width: 2592, height: 1728 },
    ]);
    expect(sheets).toHaveLength(2);
    expect(sheets[1]).toMatchObject({
      documentId: 'doc1',
      pageIndex: 1,
      name: 'Page 2',
      width: 2592,
      scale: null,
    });
  });
});

describe('projectNameFromFile', () => {
  it('strips the extension', () => {
    expect(projectNameFromFile('Smith Residence E-Set.pdf')).toBe('Smith Residence E-Set');
  });
});

describe('measurementValue', () => {
  const quarterInch: SheetScale = {
    realInchesPerPoint: presetToRealInchesPerPoint(findPreset('arch-1-4')!),
    source: 'preset',
    label: `1/4" = 1'-0"`,
  };
  it('formats a length at scale', () => {
    // 3 paper inches at 1/4" scale = 12 feet.
    const m = createMeasurement('s', 'length', [
      { x: 0, y: 0 },
      { x: 216, y: 0 },
    ]);
    expect(measurementValue(m, quarterInch)).toEqual({ real: 144, text: `12'-0"` });
  });
  it('sums every segment of a polyline', () => {
    // Two 1" paper segments at 1/4" scale = 4' + 4'.
    const m = createMeasurement('s', 'polyline', [
      { x: 0, y: 0 },
      { x: 72, y: 0 },
      { x: 72, y: 72 },
    ]);
    expect(measurementValue(m, quarterInch).text).toBe(`8'-0"`);
  });
  it('falls back to paper inches without a scale', () => {
    const m = createMeasurement('s', 'length', [
      { x: 0, y: 0 },
      { x: 72, y: 0 },
    ]);
    expect(measurementValue(m, null)).toEqual({ real: null, text: '1.00" paper' });
  });
  it('computes area in square feet', () => {
    // 1"×1" paper at 1/4" scale = 4'×4' = 16 sf.
    const m = createMeasurement('s', 'area', [
      { x: 0, y: 0 },
      { x: 72, y: 0 },
      { x: 72, y: 72 },
      { x: 0, y: 72 },
    ]);
    const v = measurementValue(m, quarterInch);
    expect(v.text).toBe('16.0 sf');
    expect(v.detail).toBe(`perimeter 16'-0"`);
  });
  it('copies points so later edits to the input do not leak in', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ];
    const m = createMeasurement('s', 'length', pts);
    pts[0].x = 99;
    expect(m.points[0].x).toBe(0);
  });
});
