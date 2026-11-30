/**
 * Drawing scale: converting distances measured on the sheet (PDF points) to
 * real-world distances.
 *
 * Everything reduces to one number per sheet: `realInchesPerPoint`.
 *   real inches = sheet points × realInchesPerPoint
 *   real sq in  = sheet sq points × realInchesPerPoint²
 */

import { distance, type Point } from './geometry';

/** PDF points per inch of paper. Fixed by the PDF spec. */
export const POINTS_PER_INCH = 72;

/** Compute a scale from two clicked points and the real distance between them. */
export function scaleFromCalibration(a: Point, b: Point, realInches: number): number {
  const d = distance(a, b);
  if (d <= 0) throw new Error('Calibration points must be different.');
  if (!(realInches > 0)) throw new Error('Real distance must be greater than zero.');
  return realInches / d;
}

/** Convert a sheet-space length (points) to real inches. */
export function toRealInches(lengthPoints: number, realInchesPerPoint: number): number {
  return lengthPoints * realInchesPerPoint;
}

/** Convert a sheet-space area (square points) to real square inches. */
export function toRealSquareInches(areaPoints: number, realInchesPerPoint: number): number {
  return areaPoints * realInchesPerPoint * realInchesPerPoint;
}

export interface PresetScale {
  id: string;
  label: string;
  /** Real inches represented by one inch of paper. */
  realInchesPerPaperInch: number;
}

/** Scale for "paperInches on the sheet = realFeet in the real world". */
function preset(id: string, label: string, paperInches: number, realFeet: number): PresetScale {
  return { id, label, realInchesPerPaperInch: (realFeet * 12) / paperInches };
}

/**
 * Common plan scales. Presets assume the PDF is at full sheet size; half-size
 * sets (e.g. a 24×36 printed to 11×17) need calibration instead.
 */
export const PRESET_SCALES: readonly PresetScale[] = [
  preset('arch-1-16', `1/16" = 1'-0"`, 1 / 16, 1),
  preset('arch-3-32', `3/32" = 1'-0"`, 3 / 32, 1),
  preset('arch-1-8', `1/8" = 1'-0"`, 1 / 8, 1),
  preset('arch-3-16', `3/16" = 1'-0"`, 3 / 16, 1),
  preset('arch-1-4', `1/4" = 1'-0"`, 1 / 4, 1),
  preset('arch-3-8', `3/8" = 1'-0"`, 3 / 8, 1),
  preset('arch-1-2', `1/2" = 1'-0"`, 1 / 2, 1),
  preset('arch-3-4', `3/4" = 1'-0"`, 3 / 4, 1),
  preset('arch-1', `1" = 1'-0"`, 1, 1),
  preset('arch-1-1-2', `1 1/2" = 1'-0"`, 1.5, 1),
  preset('arch-3', `3" = 1'-0"`, 3, 1),
  preset('eng-10', `1" = 10'`, 1, 10),
  preset('eng-20', `1" = 20'`, 1, 20),
  preset('eng-30', `1" = 30'`, 1, 30),
  preset('eng-40', `1" = 40'`, 1, 40),
  preset('eng-50', `1" = 50'`, 1, 50),
  preset('eng-60', `1" = 60'`, 1, 60),
  preset('eng-100', `1" = 100'`, 1, 100),
];

export function presetToRealInchesPerPoint(p: PresetScale): number {
  return p.realInchesPerPaperInch / POINTS_PER_INCH;
}

export function findPreset(id: string): PresetScale | undefined {
  return PRESET_SCALES.find((p) => p.id === id);
}
