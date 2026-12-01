import { describe, expect, it } from 'vitest';
import { toCsv } from './csv';

describe('toCsv', () => {
  it('writes a header, rows, CRLF line ends and a BOM', () => {
    expect(toCsv(['A', 'B'], [[1, 'x']])).toBe('﻿A,B\r\n1,x\r\n');
  });
  it('quotes commas, quotes and newlines', () => {
    const csv = toCsv(['Note'], [['Living, dining'], ['12" wide'], ['two\nlines']]);
    expect(csv).toContain('"Living, dining"');
    expect(csv).toContain('"12"" wide"');
    expect(csv).toContain('"two\nlines"');
  });
  it('leaves blanks empty and neutralizes formulas', () => {
    expect(toCsv(['A', 'B'], [[null, '=SUM(A1)']])).toBe("﻿A,B\r\n,'=SUM(A1)\r\n");
  });
  it('keeps negative numbers as numbers', () => {
    expect(toCsv(['A'], [[-2]])).toBe('﻿A\r\n-2\r\n');
  });
});
