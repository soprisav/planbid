import { describe, expect, it } from 'vitest';
import { deviceTagText, formatSize } from './deviceLabel';

describe('device tag line', () => {
  it('adds quantity and size only when there are any', () => {
    expect(deviceTagText({ tag: 'TV-01', quantity: 1 })).toBe('TV-01');
    expect(deviceTagText({ tag: 'TV-01', quantity: 1, size: 85 })).toBe('TV-01 · 85"');
    expect(deviceTagText({ tag: 'TV-01', quantity: 2, size: 65 })).toBe('TV-01 ×2 · 65"');
  });

  it('writes sizes to a tenth of an inch at most', () => {
    expect(formatSize(65.5)).toBe('65.5"');
    expect(formatSize(97.53)).toBe('97.5"');
  });
});
