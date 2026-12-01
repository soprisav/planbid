import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createMeasurement, createProject, createSheets } from '../model/factories';
import { migrateProject, ProjectFormatError } from '../model/migrations';
import { SCHEMA_VERSION } from '../model/types';
import { decodePlanbid, encodePlanbid, looksLikeZip, projectFileName } from './planbidFile';

function sampleProject() {
  const project = createProject('Smith Residence');
  const doc = { id: 'doc-1', fileName: 'E-set.pdf', sha256: 'abc', pageCount: 1 };
  project.documents = [doc];
  project.sheets = createSheets(doc, [{ width: 3456, height: 2592 }]);
  project.measurements = [
    createMeasurement(project.sheets[0].id, 'area', [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ]),
  ];
  const pdf = strToU8('%PDF-1.7 fake pdf bytes');
  return { project, documents: new Map([['doc-1', pdf]]) };
}

describe('.planbid round trip', () => {
  it('preserves the project and the PDF bytes exactly', () => {
    const { project, documents } = sampleProject();
    const file = encodePlanbid(project, documents);
    expect(looksLikeZip(file)).toBe(true);
    const back = decodePlanbid(file);
    expect(back.project).toEqual(project);
    expect(back.documents.get('doc-1')).toEqual(documents.get('doc-1'));
  });

  it('refuses to export when a PDF is missing', () => {
    const { project } = sampleProject();
    expect(() => encodePlanbid(project, new Map())).toThrow(/Missing PDF/);
  });
});

describe('decodePlanbid errors', () => {
  it('rejects non-zip data', () => {
    expect(() => decodePlanbid(strToU8('%PDF-1.7'))).toThrow(ProjectFormatError);
  });
  it('rejects a zip that is not a PlanBid file', () => {
    const z = zipSync({ 'readme.txt': strToU8('hi') });
    expect(() => decodePlanbid(z)).toThrow(/isn’t a .planbid/);
  });
  it('rejects files from a newer format', () => {
    const { project } = sampleProject();
    const z = zipSync({
      'manifest.json': strToU8(JSON.stringify({ format: 'planbid', formatVersion: 99 })),
      'project.json': strToU8(JSON.stringify(project)),
    });
    expect(() => decodePlanbid(z)).toThrow(/newer version/);
  });
  it('reports a missing PDF inside the file', () => {
    const { project } = sampleProject();
    const z = zipSync({
      'manifest.json': strToU8(JSON.stringify({ format: 'planbid', formatVersion: 1 })),
      'project.json': strToU8(JSON.stringify(project)),
    });
    expect(() => decodePlanbid(z)).toThrow(/missing the PDF "E-set.pdf"/);
  });
});

describe('migrateProject', () => {
  it('accepts the current version', () => {
    const p = createProject('x');
    expect(migrateProject(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });
  it('refuses projects from a newer PlanBid', () => {
    expect(() =>
      migrateProject({ ...createProject('x'), schemaVersion: SCHEMA_VERSION + 1 }),
    ).toThrow(/newer version/);
  });
  it('refuses garbage', () => {
    expect(() => migrateProject(null)).toThrow(ProjectFormatError);
    expect(() => migrateProject({ hello: 'world' })).toThrow(ProjectFormatError);
  });
  it('upgrades a v1 project (before sheet recognition) to the current version', () => {
    const v1 = {
      ...createProject('old'),
      schemaVersion: 1,
      sheets: [
        {
          id: 's1',
          documentId: 'd',
          pageIndex: 0,
          name: 'Page 1',
          width: 10,
          height: 10,
          scale: null,
        },
      ],
    };
    const p = migrateProject(v1);
    expect(p.schemaVersion).toBe(SCHEMA_VERSION);
    expect(p.sheets[0]).toMatchObject({
      name: 'Page 1',
      autoNamed: true,
      number: null,
      title: null,
      tags: [],
      analyzed: false,
    });
  });
  it('upgrades a v2 project: devices get the ANSI letters their quick pick now carries', () => {
    const dev = (id: string, symbolId: string) => ({ id, symbolId, tag: id });
    const v2 = {
      ...createProject('old'),
      schemaVersion: 2,
      devices: [
        dev('a', 'av.ceiling-speaker'),
        dev('b', 'av.subwoofer'),
        dev('c', 'av.display'),
        dev('d', 'electrical.dimmer'),
      ],
    };
    const p = migrateProject(v2);
    expect(p.schemaVersion).toBe(SCHEMA_VERSION);
    expect(p.devices.map((d) => d.attrs)).toEqual([
      { mount: 'C', tech: '', ref: '', tech2: '' },
      { mount: '', tech: 'S', ref: '', tech2: '' },
      { mount: '', tech: '', ref: '', tech2: '' },
      { mount: '', tech: 'DMR', ref: '', tech2: '' },
    ]);
  });
  it('fills in missing collections', () => {
    const p = createProject('x') as unknown as Record<string, unknown>;
    delete p.markups;
    expect(migrateProject(p).markups).toEqual([]);
  });
});

describe('projectFileName', () => {
  it('strips characters that are illegal in file names', () => {
    expect(projectFileName('Smith / Jones: Phase 2?')).toBe('Smith Jones Phase 2.planbid');
  });
  it('falls back for empty names', () => {
    expect(projectFileName('   ')).toBe('PlanBid project.planbid');
  });
});
