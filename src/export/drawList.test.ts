import { describe, expect, it } from 'vitest';
import { createProject } from '../model/factories';
import type { Device, Markup, Project, Sheet } from '../model/types';
import { getSymbol } from '../symbols/library';
import { ATTR_SIZE, LABEL_BACKING, LABEL_BACKING_PAD } from '../symbols/tile';
import {
  cornerNoteOps,
  backingRect,
  deviceLabelBoxes,
  deviceOps,
  markupOps,
  sheetHasMarkup,
  sheetOps,
  symbolOps,
  type DrawOp,
  type MeasureText,
} from './drawList';
import { hasLegendContent, legendPages, wrapText, LEGEND_PAGE } from './legendPage';

const measure: MeasureText = (t, size) => t.length * size * 0.5;

const texts = (ops: DrawOp[]) => ops.flatMap((o) => (o.kind === 'text' ? [o.text] : []));
const paths = (ops: DrawOp[]) => ops.filter((o) => o.kind === 'path');

function sheet(): Sheet {
  return {
    id: 's1',
    documentId: 'd1',
    pageIndex: 0,
    name: 'T-101',
    autoNamed: true,
    number: null,
    title: null,
    tags: [],
    analyzed: true,
    width: 2592,
    height: 1728,
    scale: { realInchesPerPoint: 48 / 72, source: 'preset', label: '1/4" = 1\'-0"' },
  };
}

function device(over: Partial<Device> = {}): Device {
  return {
    id: 'dev1',
    symbolId: 'av.ceiling-speaker',
    trade: 'av',
    sheetId: 's1',
    position: { x: 100, y: 200 },
    rotation: 0,
    tag: 'SPK-01',
    attrs: { mount: 'C', tech: '', ref: '', tech2: '' },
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

function project(): Project {
  const p = createProject('Demo');
  p.sheets = [sheet(), { ...sheet(), id: 's2', name: 'T-102' }];
  return p;
}

describe('markupOps', () => {
  const style = { stroke: '#e03131', strokeWidth: 2, opacity: 1 };
  it('draws an arrow as a shaft and a filled head with its tip on the end point', () => {
    const m: Markup = {
      id: 'm',
      sheetId: 's1',
      kind: 'arrow',
      style,
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
    };
    const [shaft, head] = markupOps(m);
    expect(shaft.kind === 'path' && shaft.stroke?.width).toBe(2);
    if (head.kind !== 'path') throw new Error('expected path');
    expect(head.fill).toBe('#e03131');
    expect(head.segs[0]).toEqual({ op: 'M', to: { x: 100, y: 0 } });
  });

  it('splits text into lines going down the page', () => {
    const m: Markup = {
      id: 'm',
      sheetId: 's1',
      kind: 'text',
      style,
      position: { x: 10, y: 10 },
      text: 'One\nTwo',
      fontSize: 10,
    };
    const ops = markupOps(m);
    expect(texts(ops)).toEqual(['One', 'Two']);
    const [a, b] = ops as Extract<DrawOp, { kind: 'text' }>[];
    expect(b.at.y - a.at.y).toBeCloseTo(12);
    expect(a.at.y).toBeGreaterThan(10);
    expect(a.at.y).toBeLessThan(20);
  });

  it('draws highlights see-through with multiply', () => {
    const m: Markup = {
      id: 'm',
      sheetId: 's1',
      kind: 'highlight',
      style: { stroke: '#ffd43b', strokeWidth: 0, fill: '#ffd43b', opacity: 0.35 },
      rect: { x: 0, y: 0, w: 10, h: 10 },
    };
    const [op] = markupOps(m);
    expect(op).toMatchObject({ kind: 'path', fill: '#ffd43b', opacity: 0.35, multiply: true });
  });

  it('draws clouds as curves', () => {
    const m: Markup = {
      id: 'm',
      sheetId: 's1',
      kind: 'cloud',
      style,
      rect: { x: 0, y: 0, w: 100, h: 50 },
    };
    const [op] = markupOps(m);
    if (op.kind !== 'path') throw new Error('expected path');
    expect(op.segs.some((s) => s.op === 'C')).toBe(true);
  });
});

describe('markup styles in the PDF', () => {
  const base = { stroke: '#e03131', strokeWidth: 2, opacity: 1 };
  const rect = { x: 0, y: 0, w: 100, h: 50 };

  it('fills a box under its outline, at fill opacity × opacity', () => {
    const m: Markup = {
      id: 'm',
      sheetId: 's1',
      kind: 'rect',
      style: { ...base, fill: '#1971c2', fillOpacity: 0.5, opacity: 0.8 },
      rect,
    };
    const [fill, outline] = markupOps(m);
    expect(fill).toMatchObject({ kind: 'path', fill: '#1971c2' });
    expect(fill.opacity).toBeCloseTo(0.4);
    expect(outline).toMatchObject({ kind: 'path', opacity: 0.8 });
    expect(outline.kind === 'path' && outline.fill).toBeFalsy();
  });

  it('draws dotted lines as round-capped zero-length dashes', () => {
    const m: Markup = {
      id: 'm',
      sheetId: 's1',
      kind: 'rect',
      style: { ...base, dash: 'dotted' },
      rect,
    };
    const [op] = markupOps(m);
    if (op.kind !== 'path' || !op.stroke) throw new Error('expected a stroked path');
    expect(op.stroke.dash?.[0]).toBe(0);
    expect(op.stroke.round).toBe(true);
  });

  it('puts arrowheads on both ends, or none', () => {
    const arrow = (heads: 'both' | 'none'): Markup => ({
      id: 'm',
      sheetId: 's1',
      kind: 'arrow',
      style: { ...base, heads },
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
    });
    const both = markupOps(arrow('both'));
    expect(both).toHaveLength(3);
    const tips = both.slice(1).map((o) => o.kind === 'path' && o.segs[0]);
    expect(tips).toEqual([
      { op: 'M', to: { x: 100, y: 0 } },
      { op: 'M', to: { x: 0, y: 0 } },
    ]);
    const none = markupOps(arrow('none'));
    expect(none).toHaveLength(1);
    expect(none[0].kind === 'path' && none[0].segs[0]).toEqual({ op: 'M', to: { x: 0, y: 0 } });
  });

  it('draws boxed bold text: a white box first, then bold lines', () => {
    const m: Markup = {
      id: 'm',
      sheetId: 's1',
      kind: 'text',
      style: { ...base, bold: true, boxed: true },
      position: { x: 10, y: 10 },
      text: 'NOTE',
      fontSize: 10,
    };
    const [box, text] = markupOps(m);
    expect(box).toMatchObject({ kind: 'path', fill: '#ffffff' });
    expect(text).toMatchObject({ kind: 'text', text: 'NOTE', bold: true });
  });
});

describe('polygon clouds in the PDF', () => {
  it('draws the fill under a bumpy outline that starts at the first corner', () => {
    const m: Markup = {
      id: 'm',
      sheetId: 's1',
      kind: 'polycloud',
      style: { stroke: '#e03131', strokeWidth: 1, opacity: 1, fill: '#1971c2', fillOpacity: 0.2 },
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 50, y: 80 },
      ],
    };
    const [fill, outline] = markupOps(m);
    if (fill.kind !== 'path' || outline.kind !== 'path') throw new Error('expected paths');
    expect(fill.fill).toBe('#1971c2');
    expect(outline.segs[0]).toEqual({ op: 'M', to: { x: 0, y: 0 } });
    expect(outline.segs.filter((s) => s.op === 'C').length).toBeGreaterThan(10);
  });
});

describe('pen strokes in the PDF', () => {
  it('draws one round-capped open path through every point', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 10, y: 5 },
      { x: 20, y: 0 },
    ];
    const m: Markup = {
      id: 'm',
      sheetId: 's1',
      kind: 'pen',
      style: { stroke: '#e03131', strokeWidth: 2, opacity: 1 },
      points,
    };
    const [op] = markupOps(m);
    if (op.kind !== 'path') throw new Error('expected a path');
    expect(op.stroke?.round).toBe(true);
    expect(op.fill).toBeUndefined();
    expect(op.segs.map((s) => ('to' in s ? s.to : null))).toEqual(points);
  });
});

describe('ellipses in the PDF', () => {
  it('draws a filled ellipse as curves through the middle of each side', () => {
    const m: Markup = {
      id: 'm',
      sheetId: 's1',
      kind: 'ellipse',
      style: { stroke: '#e03131', strokeWidth: 1, opacity: 1, fill: '#1971c2' },
      rect: { x: 0, y: 0, w: 200, h: 100 },
    };
    const [fill, outline] = markupOps(m);
    if (fill.kind !== 'path' || outline.kind !== 'path') throw new Error('expected paths');
    expect(fill.fill).toBe('#1971c2');
    expect(outline.segs[0]).toEqual({ op: 'M', to: { x: 0, y: 50 } });
    expect(outline.segs.some((s) => s.op === 'C')).toBe(true);
    const ends = outline.segs.flatMap((s) => (s.op === 'C' ? [s.to] : []));
    expect(ends.some((p) => Math.abs(p.x - 200) < 1e-6 && Math.abs(p.y - 50) < 1e-6)).toBe(true);
  });
});

describe('callouts in the PDF', () => {
  it('draws the leader to the tip, a white box, then the text', () => {
    const m: Markup = {
      id: 'm',
      sheetId: 's1',
      kind: 'callout',
      style: { stroke: '#e03131', strokeWidth: 1, opacity: 1 },
      tip: { x: 0, y: 0 },
      position: { x: 100, y: 100 },
      text: 'Verify rack',
      fontSize: 12,
    };
    const ops = markupOps(m);
    const [shaft, head, box, text] = ops;
    expect(shaft.kind === 'path' && shaft.stroke).toBeTruthy();
    expect(head.kind === 'path' && head.segs[0]).toEqual({ op: 'M', to: { x: 0, y: 0 } });
    expect(box).toMatchObject({ kind: 'path', fill: '#ffffff' });
    expect(text).toMatchObject({ kind: 'text', text: 'Verify rack' });
  });

  it('draws no leader when the tip is inside the box', () => {
    const m: Markup = {
      id: 'm',
      sheetId: 's1',
      kind: 'callout',
      style: { stroke: '#e03131', strokeWidth: 1, opacity: 1 },
      tip: { x: 105, y: 105 },
      position: { x: 100, y: 100 },
      text: 'Here',
      fontSize: 12,
    };
    expect(markupOps(m).map((o) => o.kind)).toEqual(['path', 'text']);
  });
});

describe('symbols and devices', () => {
  const sym = getSymbol('av.ceiling-speaker')!;

  it('draws a tile the symbol size, centered on the device', () => {
    const [tile] = symbolOps(sym, { x: 100, y: 200 });
    if (tile.kind !== 'path') throw new Error('expected path');
    const xs = tile.segs.flatMap((s) => (s.op === 'Z' ? [] : [s.to.x]));
    expect(Math.min(...xs)).toBeCloseTo(100 - sym.paperSize / 2);
    expect(Math.max(...xs)).toBeCloseTo(100 + sym.paperSize / 2);
  });

  it('keeps the icon inside the tile, rotated or not', () => {
    for (const rotation of [0, 37, 90]) {
      const ops = symbolOps(sym, { x: 0, y: 0 }, rotation).slice(1);
      for (const op of paths(ops)) {
        if (op.kind !== 'path') continue;
        for (const s of op.segs) {
          if (s.op === 'Z') continue;
          expect(Math.hypot(s.to.x, s.to.y)).toBeLessThanOrEqual(sym.paperSize * 0.75);
        }
      }
    }
  });

  it('writes the tag and letters around the device', () => {
    const ops = deviceOps(device({ quantity: 2 }), sym);
    const written = ops.filter((o) => !(o.kind === 'text' && o.backingOnly));
    expect(texts(written)).toEqual(['C', 'SPK-01 ×2']);
    const mount = written.find((o) => o.kind === 'text' && o.text === 'C');
    expect(mount).toMatchObject({ align: 'right', size: ATTR_SIZE });
  });

  it('puts white boxes under the symbol, and the letters and tag on top', () => {
    const d = device({ attrs: { mount: 'C', tech: 'W', ref: '3', tech2: 'P' } });
    const ops = deviceOps(d, sym);
    const labels = ['C', 'W', '3', 'P', 'SPK-01'];
    // 1. The boxes alone (no text), so the tile drawn next covers any overlap.
    const boxes = ops.slice(0, labels.length);
    expect(boxes.map((o) => o.kind === 'text' && o.backingOnly && o.text)).toEqual(labels);
    for (const o of boxes) expect(o.kind === 'text' && o.backing).toBe(LABEL_BACKING);
    // 2. The tile, in its own color.
    const tile = ops[labels.length];
    expect(tile.kind === 'path' && tile.fill).toBe(sym.look.fill);
    // 3. The letters last, with no box of their own.
    const letters = ops.slice(-labels.length);
    expect(letters.map((o) => o.kind === 'text' && !o.backing && o.text)).toEqual(labels);
    for (const o of symbolOps(sym, d.position)) expect(o.kind === 'text' && o.backing).toBeFalsy();
  });

  it('gives the clear-space check the same boxes the backing is drawn in', () => {
    const d = device({ attrs: { mount: 'C', tech: '', ref: '', tech2: '' } });
    const boxes = deviceLabelBoxes(d, sym, measure);
    expect(boxes.map((b) => b.text)).toEqual(['C', 'SPK-01']);
    const [mount, tag] = boxes;
    const pad = ATTR_SIZE * LABEL_BACKING_PAD;
    // Mount letter: right-aligned, ending just left of the tile.
    expect(mount.box.x + mount.box.w - pad).toBeCloseTo(d.position.x - sym.paperSize / 2 - 0.8);
    expect(mount.box.w).toBeCloseTo(measure('C', ATTR_SIZE, false) + pad * 2);
    expect(mount.box.h).toBeCloseTo(ATTR_SIZE * 0.92 + pad * 2);
    // Tag: centered under the device, below the tile.
    expect(tag.box.x + tag.box.w / 2).toBeCloseTo(d.position.x);
    expect(tag.box.y).toBeGreaterThan(d.position.y + sym.paperSize / 2 - 1);
    expect(deviceLabelBoxes(d, undefined, measure)).toEqual([]);
  });

  it('puts the backing box from the cap height to just below the baseline', () => {
    const r = backingRect(20, 10, 'right');
    const pad = 10 * LABEL_BACKING_PAD;
    expect(r.x).toBeCloseTo(-20 - pad);
    expect(r.y).toBeCloseTo(-7.2 - pad);
    expect(r.w).toBeCloseTo(20 + pad * 2);
    expect(r.h).toBeCloseTo(9.2 + pad * 2);
  });

  it('shows a placeholder when the symbol library is missing', () => {
    expect(texts(deviceOps(device(), undefined))).toEqual(['?']);
  });
});

describe('sheetOps', () => {
  it('draws only what is on the sheet, devices last (on top)', () => {
    const p = project();
    p.devices = [device(), device({ id: 'dev2', sheetId: 's2', tag: 'SPK-02' })];
    p.measurements = [
      {
        id: 'me',
        sheetId: 's1',
        kind: 'length',
        points: [
          { x: 0, y: 0 },
          { x: 72, y: 0 },
        ],
      },
    ];
    const ops = sheetOps(p, p.sheets[0], getSymbol, measure);
    const t = texts(ops);
    expect(t).toContain('4\'-0"');
    expect(t).toContain('SPK-01');
    expect(t).not.toContain('SPK-02');
    expect(t.at(-1)).toBe('SPK-01');
  });

  it('labels cable runs with label and footage', () => {
    const p = project();
    p.cableRuns = [
      {
        id: 'r',
        sheetId: 's1',
        label: 'D-001',
        points: [
          { x: 0, y: 0 },
          { x: 72, y: 0 },
        ],
        cableTypeId: p.cableTypes[0].id,
        quantity: 1,
        slackPercent: 0,
        endAllowanceFt: 0,
        fromDeviceId: null,
        toDeviceId: null,
        room: null,
        system: null,
        notes: '',
      },
    ];
    const ops = sheetOps(p, p.sheets[0], getSymbol, measure);
    expect(texts(ops)).toEqual(["D-001 · 4'"]);
    const line = ops[0];
    expect(line.kind === 'path' && line.stroke?.color).toBe(p.cableTypes[0].color);
  });

  it('knows which sheets have markup', () => {
    const p = project();
    p.devices = [device()];
    expect(sheetHasMarkup(p, 's1')).toBe(true);
    expect(sheetHasMarkup(p, 's2')).toBe(false);
  });

  it('puts the corner note inside the bottom-left of the sheet', () => {
    const s = sheet();
    const [box, label] = cornerNoteOps(s, 'Symbol legend: see last page', measure);
    if (box.kind !== 'path' || label.kind !== 'text') throw new Error('bad ops');
    for (const seg of box.segs) {
      if (seg.op === 'Z') continue;
      expect(seg.to.x).toBeGreaterThan(0);
      expect(seg.to.x).toBeLessThan(s.width / 2);
      expect(seg.to.y).toBeGreaterThan(s.height / 2);
      expect(seg.to.y).toBeLessThan(s.height);
    }
  });
});

describe('legend pages', () => {
  it('wraps text to a width and breaks words that are too long', () => {
    expect(wrapText('aaa bbb ccc', 4 * 5, 10, false, measure)).toEqual(['aaa', 'bbb', 'ccc']);
    expect(wrapText('aaa bbb', 7 * 5, 10, false, measure)).toEqual(['aaa bbb']);
    expect(wrapText('abcdefgh', 3 * 5, 10, false, measure)).toEqual(['abc', 'def', 'gh']);
  });

  it('lists symbols, letters, counts and cables for the exported sheets only', () => {
    const p = project();
    p.devices = [
      device(),
      device({ id: 'x', symbolId: 'av.inwall-speaker', sheetId: 's2', tag: 'SPKW-01' }),
    ];
    const pages = legendPages({
      project: p,
      sheetIds: ['s1'],
      lookup: (id) => {
        const s = getSymbol(id);
        return s ? { def: s, techOptions: s.techOptions } : undefined;
      },
      symbols: getSymbol,
      measure,
      dateText: 'Dec 1, 2026',
      legend: true,
      summary: true,
    });
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject(LEGEND_PAGE);
    const t = texts(pages[0].ops);
    expect(t).toContain('Demo');
    expect(t).toContain('Ceiling speaker');
    expect(t).not.toContain('In-wall speaker');
    expect(t).toContain('Ceiling');
    expect(t).toContain('Device counts');
    expect(t).not.toContain('Cable footage');
  });

  it('flows long legends onto more pages, inside the margins', () => {
    const p = project();
    p.devices = Array.from({ length: 400 }, (_, i) =>
      device({
        id: `d${i}`,
        tag: `SPK-${i}`,
        attrs: { mount: `Q${i}`, tech: '', ref: '', tech2: '' },
      }),
    );
    const pages = legendPages({
      project: p,
      sheetIds: ['s1'],
      lookup: (id) => {
        const s = getSymbol(id);
        return s ? { def: s, techOptions: s.techOptions } : undefined;
      },
      symbols: getSymbol,
      measure,
      dateText: 'today',
      legend: true,
      summary: true,
    });
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) {
      for (const op of page.ops) {
        if (op.kind === 'text') {
          expect(op.at.y).toBeLessThanOrEqual(LEGEND_PAGE.height - 30);
          expect(op.at.y).toBeGreaterThan(30);
        }
      }
    }
  });

  it('leaves out quantities for a legend-only export, and the legend for a summary-only one', () => {
    const p = project();
    p.devices = [device(), device({ id: 'd2', tag: 'SPK-02' })];
    const base = {
      project: p,
      sheetIds: ['s1'],
      lookup: (id: string) => {
        const s = getSymbol(id);
        return s ? { def: s, techOptions: s.techOptions } : undefined;
      },
      symbols: getSymbol,
      measure,
      dateText: 'today',
    };
    const legendOnly = texts(legendPages({ ...base, legend: true, summary: false })[0].ops);
    expect(legendOnly).toContain('Ceiling speaker');
    expect(legendOnly).not.toContain('Device counts');
    expect(legendOnly).not.toContain('2');
    expect(legendOnly.some((t) => t.startsWith('Symbol legend ·'))).toBe(true);

    const summaryOnly = texts(legendPages({ ...base, legend: false, summary: true })[0].ops);
    expect(summaryOnly).toContain('Device counts');
    expect(summaryOnly).not.toContain('Symbols');
    expect(summaryOnly.some((t) => t.startsWith('Takeoff summary ·'))).toBe(true);
  });

  it('knows when there is nothing to put in a legend', () => {
    const p = project();
    expect(hasLegendContent(p, ['s1'])).toBe(false);
    p.devices = [device()];
    expect(hasLegendContent(p, ['s1'])).toBe(true);
    expect(hasLegendContent(p, ['s2'])).toBe(false);
  });
});
