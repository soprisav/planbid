import { describe, expect, it } from 'vitest';
import {
  PRESET_SCALES,
  findPreset,
  presetToRealInchesPerPoint,
  scaleFromCalibration,
  toRealInches,
  toRealSquareInches,
} from './scale';

describe('scaleFromCalibration', () => {
  it('derives real inches per point from two points', () => {
    // 72 points apart on paper, user says that is 4 feet.
    const s = scaleFromCalibration({ x: 0, y: 0 }, { x: 72, y: 0 }, 48);
    expect(s).toBeCloseTo(48 / 72);
  });
  it('round-trips the calibration distance exactly', () => {
    const a = { x: 103.2, y: 55.1 };
    const b = { x: 812.7, y: 401.9 };
    const s = scaleFromCalibration(a, b, 24 * 12);
    expect(toRealInches(Math.hypot(b.x - a.x, b.y - a.y), s)).toBeCloseTo(288, 9);
  });
  it('rejects identical points and non-positive distances', () => {
    expect(() => scaleFromCalibration({ x: 1, y: 1 }, { x: 1, y: 1 }, 12)).toThrow();
    expect(() => scaleFromCalibration({ x: 0, y: 0 }, { x: 1, y: 0 }, 0)).toThrow();
    expect(() => scaleFromCalibration({ x: 0, y: 0 }, { x: 1, y: 0 }, NaN)).toThrow();
  });
});

describe('presets', () => {
  it('1/4" = 1\'-0" means one paper inch (72 pt) is 4 feet', () => {
    const s = presetToRealInchesPerPoint(findPreset('arch-1-4')!);
    expect(toRealInches(72, s)).toBeCloseTo(48);
  });
  it('1/8" = 1\'-0" means one paper inch is 8 feet', () => {
    const s = presetToRealInchesPerPoint(findPreset('arch-1-8')!);
    expect(toRealInches(72, s)).toBeCloseTo(96);
  });
  it('1" = 20\' engineering scale', () => {
    const s = presetToRealInchesPerPoint(findPreset('eng-20')!);
    expect(toRealInches(72, s)).toBeCloseTo(240);
  });
  it('has unique ids', () => {
    const ids = PRESET_SCALES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('toRealSquareInches', () => {
  it('scales area by the square of the linear scale', () => {
    // At 1/4" scale, a 1"×1" paper square (72×72 pt) is 4'×4' = 16 sf = 2304 sq in.
    const s = presetToRealInchesPerPoint(findPreset('arch-1-4')!);
    expect(toRealSquareInches(72 * 72, s)).toBeCloseTo(2304);
  });
});
