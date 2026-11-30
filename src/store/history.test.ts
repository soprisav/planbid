import { beforeEach, describe, expect, it } from 'vitest';
import { createMeasurement } from '../model/factories';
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
