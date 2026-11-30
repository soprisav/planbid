/**
 * The sheet images currently on screen, shared with the magnifier (Loupe) so it
 * can zoom into pixels that are already rendered instead of re-rendering the PDF.
 */

import type { BaseRender, DetailRender } from '../pdf/render';

export const rasters: { base: BaseRender | null; detail: DetailRender | null; dpr: number } = {
  base: null,
  detail: null,
  dpr: 1,
};
