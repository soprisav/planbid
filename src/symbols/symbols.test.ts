import { describe, expect, it } from 'vitest';
import { parseSymbolSvg, SymbolSvgError } from '../core/svgShapes';
import { buildLibraries, LIBRARIES, TILE_DEFAULT_FILL, getSymbol } from './library';
import { nextTag } from './tags';

const wrap = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">${body}</svg>`;

describe('parseSymbolSvg', () => {
  it('turns basic shapes into path data, inheriting fill/stroke from <svg>', () => {
    const r = parseSymbolSvg(
      wrap('<circle cx="12" cy="12" r="9"/><line x1="0" y1="0" x2="24" y2="24"/>'),
    );
    expect(r.viewBox).toEqual([0, 0, 24, 24]);
    expect(r.shapes).toHaveLength(2);
    expect(r.shapes[0]).toMatchObject({
      kind: 'path',
      fill: false,
      stroke: true,
      strokeWidth: 1.5,
    });
    expect((r.shapes[1] as { d: string }).d).toBe('M0 0 L24 24');
  });
  it('honours per-shape fill and stroke-width', () => {
    const r = parseSymbolSvg(
      wrap('<rect x="2" y="2" width="4" height="4" fill="currentColor" stroke-width="3"/>'),
    );
    expect(r.shapes[0]).toMatchObject({ fill: true, strokeWidth: 3 });
  });
  it('reads text', () => {
    const r = parseSymbolSvg(
      wrap('<text x="12" y="18" font-size="16" font-weight="bold">S</text>'),
    );
    expect(r.shapes[0]).toEqual({
      kind: 'text',
      x: 12,
      y: 18,
      text: 'S',
      fontSize: 16,
      bold: true,
    });
  });
  it('rejects anything outside the allowed subset', () => {
    expect(() => parseSymbolSvg(wrap('<g><circle cx="1" cy="1" r="1"/></g>'))).toThrow(
      SymbolSvgError,
    );
    expect(() => parseSymbolSvg(wrap('<image href="x.png"/>'))).toThrow(/image/);
    expect(() =>
      parseSymbolSvg(wrap('<circle cx="1" cy="1" r="1" transform="scale(2)"/>')),
    ).toThrow(/transform/);
    expect(() => parseSymbolSvg(wrap(''))).toThrow(/no shapes/);
  });
});

describe('bundled libraries', () => {
  it('load without errors and include AV, electrical and head-end symbols', () => {
    const ids = LIBRARIES.map((l) => l.id);
    expect(ids).toEqual(['av', 'electrical', 'headend']);
    expect(LIBRARIES[0].symbols.length).toBeGreaterThanOrEqual(13);
    expect(LIBRARIES[1].symbols.length).toBeGreaterThanOrEqual(23);
    expect(LIBRARIES[2].use).toBe('schematic');
    expect(LIBRARIES[2].symbols.map((s) => s.tagPrefix)).toEqual(
      expect.arrayContaining(['CP', 'SW', 'RTR', 'STB', 'AMP', 'VMX', 'PC', 'UPS']),
    );
  });
  it('cover the symbols in the project brief', () => {
    for (const id of [
      'av.ceiling-speaker',
      'av.inwall-speaker',
      'av.subwoofer',
      'av.display',
      'av.projector',
      'av.screen',
      'av.touch-panel',
      'av.keypad',
      'av.wap',
      'av.camera',
      'av.shade-blackout',
      'av.shade-solar',
      'av.equipment-rack',
      'av.network-drop',
      'av.hdmi-location',
      'electrical.duplex-receptacle',
      'electrical.gfci-receptacle',
      'electrical.switch',
      'electrical.dimmer',
      'electrical.ceiling-light',
      'electrical.recessed-light',
      'electrical.junction-box',
      'electrical.panel',
    ]) {
      expect(getSymbol(id), id).toBeDefined();
    }
  });
});

describe('size field', () => {
  it('is offered on TVs and projection screens only', () => {
    expect(getSymbol('av.display')?.sizeLabel).toBe('Screen size');
    expect(getSymbol('av.screen')?.sizeLabel).toBe('Screen size');
    expect(getSymbol('av.ceiling-speaker')?.sizeLabel).toBeUndefined();
  });
});

describe('nextTag', () => {
  it('numbers per prefix, two digits, after the highest existing', () => {
    expect(nextTag('SPK', [])).toBe('SPK-01');
    expect(nextTag('SPK', ['SPK-01', 'SPK-02', 'KP-01'])).toBe('SPK-03');
    expect(nextTag('SPK', ['SPK-01', 'SPK-07'])).toBe('SPK-08');
    expect(nextTag('KP', ['SPK-01', 'SPK-02'])).toBe('KP-01');
  });
  it('ignores hand-typed tags that do not follow the pattern', () => {
    expect(nextTag('SPK', ['SPK-LIVING', 'spk-5', 'SPK-02'])).toBe('SPK-03');
  });
  it('grows past 99', () => {
    expect(nextTag('CAN', ['CAN-99'])).toBe('CAN-100');
  });
});

describe('symbol looks', () => {
  it('draws AV as colored tiles by category and electrical as line symbols', () => {
    const spk = getSymbol('av.ceiling-speaker')!;
    expect(spk.look.style).toBe('tile');
    expect(spk.look.fill).toMatch(/^#[0-9a-f]{6}$/i);
    expect(getSymbol('av.wap')!.look.fill).not.toBe(spk.look.fill);
    const sw = getSymbol('electrical.switch')!;
    expect(sw.look).toMatchObject({ style: 'line', fill: null });
  });
  it('gives every AV category its own color', () => {
    const av = LIBRARIES.find((l) => l.id === 'av')!;
    for (const s of av.symbols) expect(s.look.fill, s.category).not.toBe(TILE_DEFAULT_FILL);
  });
});

describe('ANSI/J-STD-710 quick picks', () => {
  it('share one standard symbol and differ by their letters', () => {
    const ceiling = getSymbol('av.ceiling-speaker')!;
    const wall = getSymbol('av.inwall-speaker')!;
    const sub = getSymbol('av.subwoofer')!;
    expect(ceiling.svg).toBe(wall.svg);
    expect(ceiling.svg).toBe(sub.svg);
    expect(ceiling.defaultAttrs).toEqual({ mount: 'C', tech: '', ref: '', tech2: '' });
    expect(wall.defaultAttrs.mount).toBe('W');
    expect(sub.defaultAttrs.tech).toBe('S');
    expect(getSymbol('electrical.gfci-receptacle')!.defaultAttrs.tech).toBe('GFCI');
  });
  it('has a dual shade: one device on the shade symbol, solar + blackout', () => {
    const dual = getSymbol('av.shade-dual')!;
    expect(dual.svg).toBe(getSymbol('av.shade-blackout')!.svg);
    expect(dual.tagPrefix).toBe('SHD');
    expect(dual.defaultAttrs).toEqual({ mount: '', tech: 'M', ref: '', tech2: 'DUAL' });
    expect(dual.techOptions.some((o) => o.startsWith('DUAL – '))).toBe(true);
  });
  it('draw at the standard 1/4" square size by default', () => {
    expect(getSymbol('av.display')!.paperSize).toBe(18);
  });
  it('rejects bad attribute data in a library', () => {
    const lib = (attrs: unknown) => ({
      '/libraries/x/library.json': {
        id: 'x',
        name: 'X',
        version: '1',
        author: '',
        license: 'MIT',
        trade: 'av' as const,
        symbols: [{ id: 'x.a', name: 'A', category: 'C', svg: 'a.svg', tagPrefix: 'A', attrs }],
      },
    });
    const svgs = { '/libraries/x/a.svg': wrap('<circle cx="12" cy="12" r="5"/>') };
    expect(() => buildLibraries(lib({ size: 'C' }) as never, svgs)).toThrow(/attrs/);
    expect(() => buildLibraries(lib({ mount: 'way too long text' }) as never, svgs)).toThrow();
    expect(
      buildLibraries(lib({ mount: 'W48' }) as never, svgs)[0].symbols[0].defaultAttrs.mount,
    ).toBe('W48');
  });
});
