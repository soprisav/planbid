/** Derived real-world values for measurements. */

import { polygonArea, polylineLength } from '../core/geometry';
import { POINTS_PER_INCH, toRealInches, toRealSquareInches } from '../core/scale';
import { formatFeetInches, formatPaperInches, formatSquareFeet } from '../core/units';
import type { Measurement, SheetScale } from './types';

export interface MeasurementValue {
  /** Real inches (length/polyline) or real square inches (area); null if the sheet has no scale. */
  real: number | null;
  /** Human-readable value. */
  text: string;
}

export function measurementValue(
  m: Measurement,
  scale: SheetScale | null,
  denominator = 8,
): MeasurementValue {
  if (m.kind === 'area') {
    const area = polygonArea(m.points);
    if (!scale) return { real: null, text: 'No scale set' };
    const sqIn = toRealSquareInches(area, scale.realInchesPerPoint);
    return { real: sqIn, text: formatSquareFeet(sqIn) };
  }
  const len = polylineLength(m.points);
  if (!scale) return { real: null, text: formatPaperInches(len / POINTS_PER_INCH) };
  const inches = toRealInches(len, scale.realInchesPerPoint);
  return { real: inches, text: formatFeetInches(inches, denominator) };
}
