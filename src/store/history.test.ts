import { beforeEach, describe, expect, it } from 'vitest';
import { createMeasurement } from '../model/factories';
import { createTwoPointMarkup, markupStyle, translateMarkup } from '../model/markup';
import { emptyHistory, record, redo, undo } from './history';
import { useProjectStore } from './projectStore';

describe('history helpers', () => {
  it('undoes and redoes in order', () => {
    let h = emptyHistory<number>();
    h = record(h, 1); // present becomes 2
    h = record(h, 2); // present becomes 3
    const u1 = undo(h, 3)!;
    expect(u1.present).toBe(2);
    const u2 = undo(u1.history, u1.present)!;
    expect(u2.present).toBe(1);
    expect(undo(u2.history, u2.present)).toBeNull();
    const r1 = redo(u2.history, u2.present)!;
    expect(r1.present).toBe(2);
  });
  it('drops redo steps after a new change', () => {
    let h = record(emptyHistory<number>(), 1);
    h = undo(h, 2)!.history;
    expect(h.future).toEqual([2]);
    h = record(h, 1);
    expect(h.future).toEqual([]);
  });
  it('caps the number of steps', () => {
    let h = emptyHistory<number>();
    for (let i = 0; i < 10; i++) h = record(h, i, 3);
    expect(h.past).toEqual([7, 8, 9]);
  });
});

describe('project store undo', () => {
  const doc = { id: 'd', fileName: 'set.pdf', sha256: 'x', pageCount: 1 };
  beforeEach(() => {
    useProjectStore.getState().newProjectFromPdf(doc, [{ width: 100, height: 100 }]);
  });
  const store = () => useProjectStore.getState();
  const line = () =>
    createMeasurement(store().project!.sheets[0].id, 'length', [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ]);

  it('undoes and redoes adding a measurement', () => {
    store().addMeasurement(line());
    expect(store().project!.measurements).toHaveLength(1);
    store().undo();
    expect(store().project!.measurements).toHaveLength(0);
    store().redo();
    expect(store().project!.measurements).toHaveLength(1);
  });

  it('treats a whole drag as one undo step', () => {
    const m = line();
    store().addMeasurement(m);
    store().checkpoint();
    for (let x = 11; x <= 20; x++) store().moveMeasurementPoint(m.id, 1, { x, y: 0 }, true);
    expect(store().project!.measurements[0].points[1].x).toBe(20);
    store().undo();
    expect(store().project!.measurements[0].points[1].x).toBe(10);
  });

  it('does not record a step when nothing changes', () => {
    store().removeMeasurement('missing');
    expect(store().canUndo()).toBe(false);
  });

  it('starts a fresh history for a new project', () => {
    store().addMeasurement(line());
    store().newProjectFromPdf(doc, [{ width: 100, height: 100 }]);
    expect(store().canUndo()).toBe(false);
  });
});

describe('devices', () => {
  const doc = { id: 'd', fileName: 'set.pdf', sha256: 'x', pageCount: 1 };
  const store = () => useProjectStore.getState();
  beforeEach(() => {
    store().newProjectFromPdf(doc, [{ width: 100, height: 100 }]);
  });
  const device = () => ({
    id: 'dev-1',
    symbolId: 'av.ceiling-speaker',
    trade: 'av' as const,
    sheetId: store().project!.sheets[0].id,
    position: { x: 10, y: 10 },
    rotation: 0,
    tag: 'SPK-01',
    attrs: { mount: 'C', tech: '', ref: '', tech2: '' },
    room: null,
    system: 'Audio',
    productRef: null,
    manufacturer: null,
    model: null,
    quantity: 1,
    laborHours: null,
    notes: '',
    custom: {},
  });

  it('adds, edits and removes devices, each undoable', () => {
    store().addDevice(device());
    store().updateDevice('dev-1', { model: 'VP62R', quantity: 2 });
    expect(store().project!.devices[0]).toMatchObject({ model: 'VP62R', quantity: 2 });
    store().undo();
    expect(store().project!.devices[0].model).toBeNull();
    store().removeDevice('dev-1');
    expect(store().project!.devices).toHaveLength(0);
    store().undo();
    expect(store().project!.devices).toHaveLength(1);
  });

  it('does not record an undo step for an edit that changes nothing', () => {
    store().addDevice(device());
    const steps = store().history.past.length;
    store().updateDevice('dev-1', { system: 'Audio' });
    expect(store().history.past.length).toBe(steps);
  });

  it('treats a whole move as one undo step', () => {
    store().addDevice(device());
    store().checkpoint();
    for (let x = 11; x <= 30; x++) store().moveDevice('dev-1', { x, y: 10 }, true);
    store().undo();
    expect(store().project!.devices[0].position.x).toBe(10);
  });
});

describe('markups', () => {
  const doc = { id: 'd', fileName: 'set.pdf', sha256: 'x', pageCount: 1 };
  const store = () => useProjectStore.getState();
  beforeEach(() => {
    store().newProjectFromPdf(doc, [{ width: 100, height: 100 }]);
  });
  const cloud = () =>
    createTwoPointMarkup(
      'cloud',
      store().project!.sheets[0].id,
      { x: 0, y: 0 },
      { x: 50, y: 50 },
      markupStyle('cloud', '#e03131', 1.5),
    );

  it('adds, restyles and removes markups, each undoable', () => {
    const m = cloud();
    store().addMarkup(m);
    store().editMarkup(m.id, (cur) => ({ ...cur, style: { ...cur.style, stroke: '#1971c2' } }));
    expect(store().project!.markups[0].style.stroke).toBe('#1971c2');
    store().undo();
    expect(store().project!.markups[0].style.stroke).toBe('#e03131');
    store().removeMarkup(m.id);
    expect(store().project!.markups).toHaveLength(0);
    store().undo();
    expect(store().project!.markups).toHaveLength(1);
  });

  it('does not record an undo step for an edit that changes nothing', () => {
    const m = cloud();
    store().addMarkup(m);
    const steps = store().history.past.length;
    store().editMarkup(m.id, (cur) => cur);
    expect(store().history.past.length).toBe(steps);
  });

  it('treats a whole drag as one undo step', () => {
    const m = cloud();
    store().addMarkup(m);
    store().checkpoint();
    for (let dx = 1; dx <= 20; dx++)
      store().editMarkup(m.id, () => translateMarkup(m, dx, 0), true);
    store().undo();
    const back = store().project!.markups[0];
    expect(back.kind === 'cloud' && back.rect.x).toBe(0);
  });
});
