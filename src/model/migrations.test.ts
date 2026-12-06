import { describe, expect, it } from 'vitest';
import { createProject } from './factories';
import { migrateProject } from './migrations';
import { SCHEMA_VERSION, type Device } from './types';

describe('migrating to v10', () => {
  it('turns retired masking screens into projection screens, keeping their tag', () => {
    const device = (id: string, symbolId: string, tag: string) =>
      ({ id, sheetId: 's1', symbolId, tag, position: { x: 0, y: 0 } }) as unknown as Device;
    const v9 = {
      ...createProject('old'),
      schemaVersion: 9,
      devices: [device('a', 'av.masking-screen', 'MASK-01'), device('b', 'av.display', 'TV-01')],
    };
    const p = migrateProject(v9);
    expect(p.schemaVersion).toBe(SCHEMA_VERSION);
    expect(p.devices.map((d) => [d.symbolId, d.tag])).toEqual([
      ['av.screen', 'MASK-01'],
      ['av.display', 'TV-01'],
    ]);
  });
});
