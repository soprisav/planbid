import { describe, expect, it } from 'vitest';
import { expandPorts, portsInUse, suggestPort } from './ports';
import type { Connection } from './types';

const c = (
  id: string,
  from: string,
  to: string,
  fromPort?: string,
  toPort?: string,
): Connection => ({
  id,
  sheetId: 'S',
  fromBlockId: from,
  toBlockId: to,
  cableTypeId: 't',
  label: '',
  notes: '',
  fromPort,
  toPort,
});

describe('expandPorts', () => {
  it('expands numbered ranges and keeps plain names', () => {
    expect(expandPorts(['LAN', 'IR {1-3}', 'Out {2-3} (rear)'])).toEqual([
      'LAN',
      'IR 1',
      'IR 2',
      'IR 3',
      'Out 2 (rear)',
      'Out 3 (rear)',
    ]);
  });

  it('refuses ranges that run backwards', () => {
    expect(() => expandPorts(['IR {8-1}'])).toThrow(/count up/);
  });
});

describe('suggestPort', () => {
  const cp = expandPorts(['LAN', 'COM {1-3}', 'IR {1-8}', 'Relay {1-8}', 'Power']);
  const matrix = expandPorts(['HDMI In {1-4}', 'HDMI Out {1-4}', 'HDBaseT Out {1-4}', 'LAN']);

  it('picks the first free IR port for an IR emitter cable', () => {
    expect(suggestPort(cp, new Set(), 'IR emitter', 'from')).toBe('IR 1');
    expect(suggestPort(cp, new Set(['ir 1', 'ir 2']), 'IR emitter', 'from')).toBe('IR 3');
  });

  it('picks an output where the signal leaves and an input where it arrives', () => {
    expect(suggestPort(matrix, new Set(), 'HDMI', 'from')).toBe('HDMI Out 1');
    expect(suggestPort(matrix, new Set(), 'HDMI', 'to')).toBe('HDMI In 1');
  });

  it('keeps HDMI off HDBaseT ports (HDBaseT runs over Cat6)', () => {
    expect(suggestPort(['HDBaseT In', 'HDMI Out'], new Set(), 'HDMI', 'to')).toBeNull();
    expect(suggestPort(['HDBaseT In', 'HDMI Out'], new Set(), 'Cat6', 'to')).toBe('HDBaseT In');
  });

  it('knows Cat6 means network and HDBaseT ports', () => {
    expect(suggestPort(cp, new Set(), 'Cat6', 'from')).toBe('LAN');
    expect(suggestPort(matrix, new Set(['lan']), 'Cat6 plenum', 'from')).toBe('HDBaseT Out 1');
  });

  it('ignores the gauge numbers in a cable name', () => {
    expect(suggestPort(['HDMI In 4', 'Speaker In'], new Set(), '16/4 speaker', 'to')).toBe(
      'Speaker In',
    );
  });

  it('leaves the port blank when nothing suits', () => {
    expect(suggestPort(cp, new Set(), 'RG6 coax', 'from')).toBeNull();
    expect(suggestPort([], new Set(), 'Cat6', 'to')).toBeNull();
  });
});

describe('portsInUse', () => {
  it('collects a box’s named ports at either end, skipping one connection', () => {
    const list = [c('1', 'a', 'b', 'IR 1', 'IR In'), c('2', 'b', 'a', 'HDMI Out', ' IR 2 ')];
    expect([...portsInUse(list, 'a')].sort()).toEqual(['ir 1', 'ir 2']);
    expect([...portsInUse(list, 'a', '2')]).toEqual(['ir 1']);
  });
});

describe('power', () => {
  it('runs from a PDU outlet to the gear’s power port', () => {
    const pdu = ['Power In', 'Outlet 1', 'Outlet 2'];
    expect(suggestPort(pdu, new Set(), 'Power', 'from')).toBe('Outlet 1');
    expect(suggestPort(pdu, new Set(['outlet 1']), 'Power', 'from')).toBe('Outlet 2');
    expect(suggestPort(pdu, new Set(), 'Power', 'to')).toBe('Power In');
    expect(suggestPort(['LAN', 'Power'], new Set(), 'Power', 'to')).toBe('Power');
  });
});
