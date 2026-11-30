import { describe, expect, it } from 'vitest';
import { formatFeetInches, formatSquareFeet, parseLength } from './units';

describe('formatFeetInches', () => {
  it.each([
    [0, `0'-0"`],
    [6, `0'-6"`],
    [12, `1'-0"`],
    [294.5, `24'-6 1/2"`],
    [0.125, `0'-0 1/8"`],
    [11.99, `1'-0"`], // rounds up and carries into feet
    [143.9375, `12'-0"`], // 11'-11 15/16" rounds to 12'-0" at 1/8"
    [30.75, `2'-6 3/4"`],
  ])('formats %d in as %s', (inches, expected) => {
    expect(formatFeetInches(inches)).toBe(expected);
  });
  it('respects a finer denominator', () => {
    expect(formatFeetInches(143.9375, 16)).toBe(`11'-11 15/16"`);
  });
  it('reduces fractions', () => {
    expect(formatFeetInches(6.25, 16)).toBe(`0'-6 1/4"`);
  });
});

describe('formatSquareFeet', () => {
  it('converts and formats', () => {
    expect(formatSquareFeet(144 * 1234.56)).toBe('1,234.6 sf');
  });
});

describe('parseLength', () => {
  it.each([
    [`24'`, 288],
    [`24'-6"`, 294],
    [`24' 6"`, 294],
    [`24'6"`, 294],
    [`24'-6 1/2"`, 294.5],
    [`24'-6-1/2"`, 294.5],
    [`24' 6`, 294],
    [`6"`, 6],
    [`6 1/2"`, 6.5],
    [`1/2"`, 0.5],
    [`24.5'`, 294],
    [`24.5`, 294],
    [`24`, 288],
    [`10ft`, 120],
    [`10 ft 6 in`, 126],
    [`10 feet 6 inches`, 126],
    [`  12’-0”  `, 144],
    [`.5'`, 6],
  ])('parses %s as %d inches', (input, expected) => {
    expect(parseLength(input)).toBeCloseTo(expected);
  });

  it.each([``, `abc`, `24'-6"x`, `1/0"`, `--`, `6"6"`, `5' 3' `, `-5'`])('rejects %s', (input) => {
    expect(parseLength(input)).toBeNull();
  });

  it('round-trips with formatFeetInches', () => {
    for (const inches of [0.5, 7, 100.25, 1234.875]) {
      expect(parseLength(formatFeetInches(inches))).toBeCloseTo(inches);
    }
  });
});
