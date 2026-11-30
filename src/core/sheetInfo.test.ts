import { describe, expect, it } from 'vitest';
import { analyzeSheetText, classify, type TextItem } from './sheetInfo';

/** Ordinary drawing notes spread across the sheet (sets the "typical" text size). */
function notes(n = 40, size = 9): TextItem[] {
  return Array.from({ length: n }, (_, i) => ({
    str: `NOTE ${i}`,
    x: (i % 10) / 12,
    y: Math.floor(i / 10) / 6,
    size,
  }));
}

describe('analyzeSheetText', () => {
  it('reads a commercial title block (number below a two-line title)', () => {
    const items = [
      ...notes(),
      { str: 'A-110', x: 0.91, y: 0.95, size: 30.7 },
      { str: 'REFLECTED CEILING', x: 0.9, y: 0.93, size: 18.4 },
      { str: 'LIGHTING PLAN', x: 0.91, y: 0.94, size: 18.4 },
      { str: 'ISSUED / REVISED', x: 0.89, y: 0.78, size: 8.7 },
    ];
    expect(analyzeSheetText(items)).toEqual({
      number: 'A-110',
      title: 'REFLECTED CEILING LIGHTING PLAN',
      tags: ['rcp', 'lighting'],
    });
  });

  it('reads a residential title block and ignores grid bubbles and revision dates', () => {
    const items = [
      ...notes(),
      { str: 'A.2.001', x: 0.92, y: 0.97, size: 54 },
      { str: 'LOWER LEVEL FLOOR', x: 0.92, y: 0.91, size: 20 },
      { str: 'PLAN', x: 0.94, y: 0.92, size: 20 },
      { str: 'K', x: 0.86, y: 0.96, size: 18.9 }, // grid bubble
      { str: '05.20.24 Change Order #1', x: 0.92, y: 0.77, size: 15 },
      { str: 'Sheet #:', x: 0.92, y: 0.93, size: 8.1 },
    ];
    const r = analyzeSheetText(items);
    expect(r.number).toBe('A.2.001');
    expect(r.title).toBe('LOWER LEVEL FLOOR PLAN');
    expect(r.tags).toContain('floor-plan');
  });

  it('prefers the number in the far corner over a bigger detail bubble nearby', () => {
    const items = [
      ...notes(),
      { str: 'C6', x: 0.7, y: 0.7, size: 40 }, // detail callout
      { str: 'G-012', x: 0.92, y: 0.96, size: 31 },
      { str: 'CEILING DETAILS', x: 0.91, y: 0.95, size: 19 },
    ];
    expect(analyzeSheetText(items).number).toBe('G-012');
  });

  it('accepts lowercase suffixes like G-009a', () => {
    const items = [...notes(), { str: 'G-009a', x: 0.92, y: 0.96, size: 31 }];
    expect(analyzeSheetText(items).number).toBe('G-009a');
  });

  it('does not mistake ordinary-size tags for a sheet number', () => {
    const items = [...notes(), { str: 'FA-1', x: 0.9, y: 0.9, size: 9 }];
    expect(analyzeSheetText(items).number).toBeNull();
  });

  it('flags scanned sheets (no real text)', () => {
    expect(analyzeSheetText([{ str: 'x', x: 0.5, y: 0.5, size: 10 }]).tags).toEqual(['no-text']);
    expect(analyzeSheetText(notes(10)).tags).toEqual(['no-text']);
  });
});

describe('classify', () => {
  it.each([
    ['A-100', 'CONSTRUCTION PLAN GROUND FLOOR & CELLAR', ['floor-plan']],
    ['A-120', 'POWER PLAN', ['power']],
    ['A.10.001', 'LOWER LEVEL RCP', ['rcp']],
    ['E-120', 'ELECTRICAL LOW VOLTAGE PLAN', ['low-voltage', 'electrical']],
    ['E-110', 'ELECTRICAL POWER PLAN', ['power', 'electrical']],
    ['A-150', 'ROOF PLAN', ['roof']],
    ['T-001', 'TITLE SHEET', ['general']], // T means "title" here, not technology
    ['M-100', 'MECHANICAL DUCTWORK PLAN', ['mechanical']],
  ])('%s %s', (number, title, expected) => {
    expect(classify(number, title).sort()).toEqual([...expected].sort());
  });

  it('does not call an RCP a floor plan even when it names the level', () => {
    expect(classify('A.10.002', 'MAIN LEVEL RCP')).not.toContain('floor-plan');
  });
});
