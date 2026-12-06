/**
 * Loads every symbol library in /libraries at build time. Each library is a
 * folder with library.json + SVG files (see libraries/README.md).
 */

import { parseSymbolSvg, type ParsedSymbol } from '../core/svgShapes';
import type { DeviceAttrs, SymbolDef, Trade } from '../model/types';
import { TILE_DEFAULT_FILL, TILE_INK } from './tile';

interface LibraryJson {
  id: string;
  name: string;
  version: string;
  author: string;
  license: string;
  trade: Trade;
  /** "tile": colored rounded squares (AV). "line": traditional line symbols (default). */
  style?: SymbolStyle;
  /** Tile fill per category, e.g. { "Audio": "#ffc04d" }. */
  categoryColors?: Record<string, string>;
  /** Line color for "line" libraries. */
  color?: string;
  symbols: {
    id: string;
    name: string;
    /** Palette label when the name is too long to fit under an icon. */
    short?: string;
    category: string;
    svg: string;
    tagPrefix: string;
    paperSize?: number;
    defaultLaborHours?: number | null;
    defaultSystem?: string;
    /** Letters a new device starts with, e.g. { "mount": "C" } for a ceiling speaker. */
    attrs?: Partial<DeviceAttrs>;
    /** Suggested technology letters (from the standard), e.g. ["S – Subwoofer"]. */
    techOptions?: string[];
    /** Devices get a size in inches under this name (e.g. "Screen size"), shown after the tag. */
    sizeLabel?: string;
  }[];
}

export type SymbolStyle = 'tile' | 'line';

/** How a symbol is drawn: its style and colors. */
export interface SymbolLook {
  style: SymbolStyle;
  /** Tile fill; null for line symbols. */
  fill: string | null;
  /** Color of the icon itself. */
  ink: string;
}

export interface LoadedSymbol extends SymbolDef, ParsedSymbol {
  libraryId: string;
  look: SymbolLook;
  /** "CODE – Meaning" suggestions for the technology attributes. */
  techOptions: string[];
  /** Short palette label. */
  shortName: string;
}

/** ANSI/J-STD-710 mounting abbreviations (Table 2), offered on every device. */
export const MOUNT_OPTIONS = [
  'C – Ceiling',
  'D – Desk / table',
  'F – Flush',
  'FL – Floor',
  'G – Ground',
  'H – Hidden',
  'M – Mullion',
  'O – Outdoor',
  'P – Pedestal',
  'RK – Rack',
  'R – Roof',
  'REC – Recessed',
  'S – Surface',
  'W – Wall',
];

const ATTR_KEYS = ['mount', 'tech', 'ref', 'tech2'] as const;
const ATTR_TEXT = /^[A-Z0-9/'".-]{0,8}$/;

// Re-exported for existing imports; they live in tile.ts so drawing code can
// use them without loading (and validating) every library.
export { TILE_DEFAULT_FILL, TILE_INK };
const LINE_DEFAULT_COLOR = '#495057';
const HEX = /^#[0-9a-f]{6}$/i;

function lookFor(lib: LibraryJson, category: string): SymbolLook {
  const style = lib.style ?? 'line';
  if (style !== 'tile' && style !== 'line') {
    throw new Error(`${lib.id}: style should be "tile" or "line"`);
  }
  for (const [name, c] of Object.entries(lib.categoryColors ?? {})) {
    if (!HEX.test(c)) throw new Error(`${lib.id}: color for "${name}" should look like #ffc04d`);
  }
  if (lib.color !== undefined && !HEX.test(lib.color)) {
    throw new Error(`${lib.id}: color should look like #d9480f`);
  }
  return style === 'tile'
    ? { style, fill: lib.categoryColors?.[category] ?? TILE_DEFAULT_FILL, ink: TILE_INK }
    : { style, fill: null, ink: lib.color ?? LINE_DEFAULT_COLOR };
}

export interface LoadedLibrary {
  id: string;
  name: string;
  trade: Trade;
  symbols: LoadedSymbol[];
}

/** Default drawn size: 18 pt = 1/4" on paper, the ANSI/J-STD-710 square symbol. */
export const DEFAULT_PAPER_SIZE = 18;

const jsonFiles = import.meta.glob<LibraryJson>('/libraries/*/library.json', {
  eager: true,
  import: 'default',
});
const svgFiles = import.meta.glob<string>('/libraries/*/*.svg', {
  eager: true,
  query: '?raw',
  import: 'default',
});

export function buildLibraries(
  json: Record<string, LibraryJson>,
  svgs: Record<string, string>,
): LoadedLibrary[] {
  const seen = new Set<string>();
  return Object.entries(json)
    .map(([path, lib]) => {
      const folder = path.slice(0, path.lastIndexOf('/'));
      const symbols = lib.symbols.map((s): LoadedSymbol => {
        if (seen.has(s.id)) throw new Error(`Duplicate symbol id "${s.id}"`);
        seen.add(s.id);
        const svg = svgs[`${folder}/${s.svg}`];
        if (svg === undefined) {
          throw new Error(`${folder.slice(1)}/library.json: no file ${s.svg} for "${s.id}"`);
        }
        let parsed: ParsedSymbol;
        try {
          parsed = parseSymbolSvg(svg);
        } catch (e) {
          throw new Error(`${folder.slice(1)}/${s.svg}: ${(e as Error).message}`);
        }
        const defaultAttrs: DeviceAttrs = { mount: '', tech: '', ref: '', tech2: '' };
        for (const [k, v] of Object.entries(s.attrs ?? {})) {
          if (!(ATTR_KEYS as readonly string[]).includes(k) || typeof v !== 'string') {
            throw new Error(`"${s.id}": attrs may only set mount, tech, ref, tech2`);
          }
          if (!ATTR_TEXT.test(v))
            throw new Error(`"${s.id}": attribute "${v}" should be short capitals`);
          defaultAttrs[k as keyof DeviceAttrs] = v;
        }
        if (!/^[A-Z0-9]{1,6}$/.test(s.tagPrefix)) {
          throw new Error(`"${s.id}": tagPrefix should be 1–6 capital letters/digits`);
        }
        return {
          id: s.id,
          libraryId: lib.id,
          look: lookFor(lib, s.category),
          name: s.name,
          category: s.category,
          trade: lib.trade,
          svg,
          tagPrefix: s.tagPrefix,
          paperSize: s.paperSize ?? DEFAULT_PAPER_SIZE,
          defaultLaborHours: s.defaultLaborHours ?? null,
          defaultProduct: null,
          defaultSystem: s.defaultSystem,
          defaultAttrs,
          techOptions: s.techOptions ?? [],
          sizeLabel: s.sizeLabel,
          shortName: s.short ?? s.name,
          ...parsed,
        };
      });
      return { id: lib.id, name: lib.name, trade: lib.trade, symbols };
    })
    .sort((a, b) => (a.trade === 'av' ? -1 : b.trade === 'av' ? 1 : a.name.localeCompare(b.name)));
}

export const LIBRARIES: LoadedLibrary[] = buildLibraries(jsonFiles, svgFiles);

const byId = new Map(LIBRARIES.flatMap((l) => l.symbols).map((s) => [s.id, s]));

export function getSymbol(id: string): LoadedSymbol | undefined {
  return byId.get(id);
}
