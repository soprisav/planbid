/**
 * Loads every symbol library in /libraries at build time. Each library is a
 * folder with library.json + SVG files (see libraries/README.md).
 */

import { parseSymbolSvg, type ParsedSymbol } from '../core/svgShapes';
import type { SymbolDef, Trade } from '../model/types';

interface LibraryJson {
  id: string;
  name: string;
  version: string;
  author: string;
  license: string;
  trade: Trade;
  symbols: {
    id: string;
    name: string;
    category: string;
    svg: string;
    tagPrefix: string;
    paperSize?: number;
    defaultLaborHours?: number | null;
    defaultSystem?: string;
  }[];
}

export interface LoadedSymbol extends SymbolDef, ParsedSymbol {
  libraryId: string;
}

export interface LoadedLibrary {
  id: string;
  name: string;
  trade: Trade;
  symbols: LoadedSymbol[];
}

/** Default drawn size: 16 pt ≈ 0.22" on paper, a typical plan symbol. */
export const DEFAULT_PAPER_SIZE = 16;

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
        if (svg === undefined) throw new Error(`${lib.id}: missing ${s.svg} for "${s.id}"`);
        let parsed: ParsedSymbol;
        try {
          parsed = parseSymbolSvg(svg);
        } catch (e) {
          throw new Error(`${lib.id}/${s.svg}: ${(e as Error).message}`);
        }
        if (!/^[A-Z0-9]{1,6}$/.test(s.tagPrefix)) {
          throw new Error(`"${s.id}": tagPrefix should be 1–6 capital letters/digits`);
        }
        return {
          id: s.id,
          libraryId: lib.id,
          name: s.name,
          category: s.category,
          trade: lib.trade,
          svg,
          tagPrefix: s.tagPrefix,
          paperSize: s.paperSize ?? DEFAULT_PAPER_SIZE,
          defaultLaborHours: s.defaultLaborHours ?? null,
          defaultProduct: null,
          defaultSystem: s.defaultSystem,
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
