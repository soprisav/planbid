/**
 * Drawing tools: Calibrate and Length (two clicks), Polyline and Area (any
 * number of clicks, then finish). Shift keeps each new segment horizontal,
 * vertical or at 45° to the previous point.
 *
 * Finishing a polyline/area: double-click, press Enter, tap the Finish button,
 * or (area only) click the first point again.
 */

import { distance, snapAngle, type Point } from '../core/geometry';
import { attachments, nextCableLabel, runRoom } from '../model/cable';
import { createCableRun, createMeasurement } from '../model/factories';
import { isSchematic } from '../model/schematic';
import type { MeasurementKind } from '../model/types';
import { getSymbol } from '../symbols/library';
import { useProjectStore } from '../store/projectStore';
import { useUiStore, type ToolId } from '../store/uiStore';
import { finishPolyCloud, markupHint } from './markupTool';
import { pickDevice } from './symbolTool';

/** Below this many points apart, a click is treated as an accidental double-click. */
const MIN_SEGMENT_POINTS = 0.5;

const KIND_FOR_TOOL: Partial<Record<ToolId, MeasurementKind>> = {
  length: 'length',
  polyline: 'polyline',
  area: 'area',
};

export const MIN_POINTS: Partial<Record<ToolId, number>> = {
  cable: 2,
  calibrate: 2,
  length: 2,
  polyline: 2,
  area: 3,
};

export function isMultiPointTool(tool: ToolId): boolean {
  return tool === 'polyline' || tool === 'area' || tool === 'cable';
}

/** Snap `p` against `anchor` when Shift is held. */
export function constrain(anchor: Point | undefined, p: Point, shift: boolean): Point {
  return anchor && shift ? snapAngle(anchor, p) : p;
}

/** Where the next point would land, given the draft so far. */
export function constrainPoint(p: Point, shift: boolean): Point {
  const draft = useUiStore.getState().draft;
  return constrain(draft[draft.length - 1], p, shift);
}

/**
 * A click/tap on the sheet with a drawing tool.
 * `closeTolerance` (sheet points) is how near the first point counts as "closing" an area.
 */
export function handleToolClick(raw: Point, shift: boolean, closeTolerance: number): void {
  const ui = useUiStore.getState();
  const sheetId = ui.activeSheetId;
  const tool = ui.tool;
  if (!sheetId || !MIN_POINTS[tool]) return;

  const draft = ui.draft;
  const last = draft[draft.length - 1];
  // Cable runs snap to devices: a click on a device lands exactly on it, and a
  // click on a device after the first point finishes the run there.
  if (tool === 'cable') {
    const project = useProjectStore.getState().project;
    const device = pickDevice(
      (project?.devices ?? []).filter((d) => d.sheetId === sheetId),
      raw,
      closeTolerance / 1.5,
    );
    const p = device ? { ...device.position } : constrain(last, raw, shift);
    if (last && distance(last, p) < MIN_SEGMENT_POINTS) return;
    ui.setDraft([...draft, p]);
    if (device && draft.length >= 1) finishDraft();
    return;
  }
  const p = constrain(last, raw, shift);
  if (last && distance(last, p) < MIN_SEGMENT_POINTS) return;

  if (isMultiPointTool(tool)) {
    if (tool === 'area' && draft.length >= 3 && distance(raw, draft[0]) <= closeTolerance) {
      finishDraft();
      return;
    }
    ui.setDraft([...draft, p]);
    return;
  }

  // Two-click tools.
  if (draft.length === 0) {
    ui.setDraft([p]);
    return;
  }
  const a = draft[0];
  ui.setDraft([]);
  if (tool === 'calibrate') {
    ui.setPendingCalibration({ sheetId, a, b: p });
  } else {
    commit(sheetId, 'length', [a, p]);
  }
}

/** Finish a polyline/area. Returns false if there aren't enough points yet. */
export function finishDraft(): boolean {
  const ui = useUiStore.getState();
  if (ui.tool === 'cable') return finishCable();
  if (ui.tool === 'markup') return finishPolyCloud();
  const kind = KIND_FOR_TOOL[ui.tool];
  const min = MIN_POINTS[ui.tool] ?? Infinity;
  if (!ui.activeSheetId || !kind || !isMultiPointTool(ui.tool) || ui.draft.length < min) {
    return false;
  }
  const points = ui.draft;
  ui.setDraft([]);
  commit(ui.activeSheetId, kind, points);
  return true;
}

/** The cable type the Cable tool is drawing with. */
export function activeCableType() {
  const project = useProjectStore.getState().project;
  const id = useUiStore.getState().activeCableTypeId;
  return project?.cableTypes.find((t) => t.id === id) ?? project?.cableTypes[0] ?? null;
}

function finishCable(): boolean {
  const ui = useUiStore.getState();
  const project = useProjectStore.getState().project;
  const type = activeCableType();
  if (!project || !type || !ui.activeSheetId || ui.draft.length < 2) return false;
  const points = ui.draft;
  ui.setDraft([]);
  const ends = attachments(points, project.devices, ui.activeSheetId);
  const run = createCableRun(
    ui.activeSheetId,
    type,
    points,
    nextCableLabel(type, [...project.cableRuns, ...project.connections]),
    project.settings,
    // The run belongs to the room of the device it starts from (not the Symbols panel's room).
    { ...ends, room: runRoom(project.devices, ends) },
  );
  useProjectStore.getState().addCableRun(run);
  useUiStore.getState().select(run.id);
  return true;
}

/** Remove the last placed point of the shape being drawn. */
export function undoDraftPoint(): boolean {
  const ui = useUiStore.getState();
  if (ui.draft.length === 0) return false;
  ui.setDraft(ui.draft.slice(0, -1));
  return true;
}

function commit(sheetId: string, kind: MeasurementKind, points: Point[]) {
  const m = createMeasurement(sheetId, kind, points);
  useProjectStore.getState().addMeasurement(m);
  useUiStore.getState().select(m.id);
}

function onSchematicPage(): boolean {
  const p = useProjectStore.getState().project;
  return isSchematic(p?.sheets.find((s) => s.id === useUiStore.getState().activeSheetId));
}

function symbolHint(click: string, touch: boolean): string {
  const ui = useUiStore.getState();
  const p = useProjectStore.getState().project;
  const symbol = ui.activeSymbolId ? getSymbol(ui.activeSymbolId) : undefined;
  const more = `keep ${touch ? 'tapping' : 'clicking'} to place more · Esc when done`;
  if (isSchematic(p?.sheets.find((s) => s.id === ui.activeSheetId))) {
    const n = ui.placingBatch?.deviceIds.length;
    if (n) return `${click} where the first of the ${n} boxes goes · Esc to cancel`;
    const device = p?.devices.find((d) => d.id === ui.placingDeviceId);
    if (device) return `${click} where ${device.tag} goes · Esc to cancel`;
    if (symbol?.use === 'schematic')
      return `${click} to place ${symbol.name.toLowerCase()} · ${more}`;
    return `Pick head-end gear or a device from your plans in the panel on the right`;
  }
  if (symbol?.use !== 'plan') return 'Pick a symbol in the panel on the right';
  return `${click} to place · ${more}`;
}

export function toolHint(tool: ToolId, draftLength: number, touch: boolean): string {
  const click = touch ? 'Tap' : 'Click';
  const shift = touch ? '' : ' · Shift for straight lines';
  switch (tool) {
    case 'length':
      return draftLength === 0
        ? `${click} the start point`
        : `${click} the end point${shift} · Esc to cancel`;
    case 'calibrate':
      return draftLength === 0
        ? `${click} one end of a known dimension`
        : `${click} the other end${shift} · Esc to cancel`;
    case 'polyline':
      return draftLength === 0
        ? `${click} the start of the run`
        : `${click} each turn${shift} · ${touch ? 'Finish' : 'double-click or Enter'} when done`;
    case 'area':
      return draftLength === 0
        ? `${click} a corner of the area`
        : draftLength < 3
          ? `${click} the next corner${shift}`
          : `${click} the next corner, or the first corner to close${touch ? '' : ' · Enter to finish'}`;
    case 'cable': {
      const type = activeCableType();
      if (!type) return 'Add a cable type in the panel on the right';
      if (onSchematicPage()) {
        const fromId = useUiStore.getState().connectFromId;
        if (!fromId) return `${click} the box the ${type.name} comes from`;
        const p = useProjectStore.getState().project;
        const from = p?.schematicBlocks.find((b) => b.id === fromId);
        if (from && from.sheetId !== useUiStore.getState().activeSheetId) {
          const tag = p?.devices.find((d) => d.id === from.deviceId)?.tag ?? 'the box';
          const page = p?.sheets.find((x) => x.id === from.sheetId)?.name ?? 'another page';
          return `${click} the box the ${type.name} from ${tag} (${page}) goes to · Esc to cancel`;
        }
        return `${click} the box the ${type.name} goes to, here or on another page · Esc to cancel`;
      }
      return draftLength === 0
        ? `${click} a device or the start of the ${type.name} run`
        : `${click} each turn${shift} · ${click.toLowerCase()} a device to end there · ${touch ? 'Finish' : 'Enter'} to end anywhere`;
    }
    case 'markup':
      return markupHint(useUiStore.getState().markupKind, draftLength, touch);
    case 'symbol':
      return symbolHint(click, touch);
    default:
      return touch
        ? 'Tap to select · drag to pan · pinch to zoom'
        : 'Click to select · drag to pan · scroll to zoom';
  }
}
