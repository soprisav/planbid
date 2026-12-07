/**
 * The sheet viewer: owns zoom/pan/edit input and stacks the PDF and markup layers.
 *
 * Input model (same on mouse, trackpad, touch and Apple Pencil):
 * - Drag (any tool) pans. A click/tap that doesn't move places a point (drawing
 *   tools) or selects a measurement (Select tool).
 * - Dragging a measurement's dot moves that point, with a magnifier. In the
 *   Select tool any measurement's dots can be grabbed; in drawing tools only
 *   the selected one's, and only when you're not mid-drawing.
 * - Double-click (or Enter / the Finish button) completes a polyline or area.
 * - Markups: click to select; then drag to move, or drag a dot to reshape.
 *   Double-click a text markup to edit it, or a device, cable run or markup for its details.
 * - Two fingers pinch-zoom and pan.
 * - Trackpad pinch / Ctrl+wheel zooms; mouse wheel zooms; trackpad two-finger scroll pans.
 * - Middle mouse button or Space+drag always pans.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Point } from '../core/geometry';
import { hitHandle, pickShape, type HitShape } from '../core/hitTest';
import { attachments } from '../model/cable';
import {
  clampZoom,
  fitView,
  panBy,
  pinchView,
  screenToSheet,
  zoomAt,
  type Size,
  type View,
} from '../core/viewport';
import {
  constrainMarkupEnd,
  fixedPointForHandle,
  hitMarkup,
  markupHandles,
  markupOutline,
  pickMarkup,
  reshapeMarkup,
  translateMarkup,
} from '../model/markup';
import { NO_ITEMS, type Items } from '../model/selection';
import { isSchematic, pickBlock } from '../model/schematic';
import { offsetThrough, pageConnections, pickConnection, pickFlag } from '../model/connection';
import type { CableRun, Device, Markup, Measurement, SchematicBlock, Sheet } from '../model/types';
import { useProjectStore } from '../store/projectStore';
import { DRAWING_TOOLS, useUiStore } from '../store/uiStore';
import {
  MIN_POINTS,
  constrain,
  constrainPoint,
  finishDraft,
  handleToolClick,
  isMultiPointTool,
  toolHint,
  undoDraftPoint,
} from '../tools/drawTools';
import { finishPenStroke, handleMarkupClick } from '../tools/markupTool';
import { selectionItems, setHoverPoint, snapOffset } from '../tools/editSelection';
import { snapDevicePoint } from '../tools/grid';
import { pickDevice, placeSymbol } from '../tools/symbolTool';
import { GridLayer } from './GridLayer';
import { Loupe } from './Loupe';
import { COLORS } from './colors';
import { OverlayLayer } from './OverlayLayer';
import { PdfLayer } from './PdfLayer';
import { PaperLayer } from './SchematicShapes';
import {
  connectionsOn,
  DRAG_DEVICE,
  DRAG_SYMBOL,
  handleConnectClick,
  pageScale,
  pickFrameAt,
  settleIntoFrames,
  withFrameBoxes,
  placeDeviceBlock,
  placeGear,
  placeOnSchematic,
} from '../tools/schematicTool';
import { TextEditor } from './TextEditor';
import { MinusIcon, PlusIcon } from '../panels/Icons';
import { zoomActiveBy } from './viewActions';
import { zoomPercent } from '../core/viewport';

type Gesture =
  | {
      kind: 'press';
      pointerId: number;
      start: Point;
      startView: View;
      moved: boolean;
      panOnly: boolean;
      threshold: number;
    }
  | {
      kind: 'handle';
      pointerId: number;
      start: Point;
      measurementId: string;
      index: number;
      moved: boolean;
      threshold: number;
    }
  | {
      kind: 'device';
      pointerId: number;
      start: Point;
      deviceId: string;
      startPos: Point;
      moved: boolean;
      threshold: number;
    }
  | {
      kind: 'markupMove';
      pointerId: number;
      start: Point;
      original: Markup;
      moved: boolean;
      threshold: number;
    }
  | {
      kind: 'markupHandle';
      pointerId: number;
      start: Point;
      original: Markup;
      index: number;
      fixed: Point;
      moved: boolean;
      threshold: number;
    }
  /** Dragging a Shift+click group: everything selected moves together. */
  | {
      kind: 'groupMove';
      pointerId: number;
      start: Point;
      original: Items;
      moved: boolean;
      threshold: number;
    }
  | { kind: 'pinch'; startView: View; startMid: Point; startDist: number }
  /** Dragging a selected connection's middle leg sideways (its offset). */
  | {
      kind: 'connectionOffset';
      pointerId: number;
      start: Point;
      connectionId: string;
      /** Its path with no offset, which the drag measures from. */
      base: Point[];
      moved: boolean;
      threshold: number;
    }
  /** Drawing with the pen: every reported position, in sheet points. */
  | { kind: 'stroke'; pointerId: number; points: Point[] };

/** Grab radius for dots and lines, in screen pixels. Fingers need more room. */
const HIT_PX = { mouse: 8, pen: 10, touch: 22 } as Record<string, number>;

function useElementSize(ref: React.RefObject<HTMLElement | null>): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width: Math.round(width), height: Math.round(height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

/** Heuristic: a classic mouse wheel sends whole-line or large integer steps with no sideways motion. */
function isMouseWheel(e: WheelEvent): boolean {
  if (e.deltaMode !== 0) return true;
  return e.deltaX === 0 && Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 50;
}

/** Device symbols on a plan sheet. None on schematic pages: devices show there as boxes. */
function devicesOn(sheetId: string): Device[] {
  const p = useProjectStore.getState().project;
  if (!p || isSchematic(p.sheets.find((s) => s.id === sheetId))) return [];
  return p.devices.filter((d) => d.sheetId === sheetId);
}

function blocksOn(sheetId: string): SchematicBlock[] {
  return (useProjectStore.getState().project?.schematicBlocks ?? []).filter(
    (b) => b.sheetId === sheetId,
  );
}

function markupsOn(sheetId: string): Markup[] {
  return (useProjectStore.getState().project?.markups ?? []).filter((m) => m.sheetId === sheetId);
}

/**
 * Measurements and cable runs on a sheet, as one list of editable polylines
 * (same dots, same dragging). Cable runs come last, so they're on top.
 */
function editableShapes(sheetId: string): HitShape[] {
  const p = useProjectStore.getState().project;
  return [
    ...(p?.measurements ?? []).filter((m) => m.sheetId === sheetId),
    ...(p?.cableRuns ?? [])
      .filter((r) => r.sheetId === sheetId)
      .map((r) => ({ id: r.id, kind: 'polyline' as const, points: r.points })),
  ];
}

function cableRun(id: string): CableRun | undefined {
  return useProjectStore.getState().project?.cableRuns.find((r) => r.id === id);
}

function measurementsOn(sheetId: string): Measurement[] {
  return (useProjectStore.getState().project?.measurements ?? []).filter(
    (m) => m.sheetId === sheetId,
  );
}

/** What a pointer move needs, kept so a drag can be applied on the next frame. */
interface MoveInput {
  p: Point;
  pointerId: number;
  pointerType: string;
  shiftKey: boolean;
  /** Alt/Option held: place or drag a symbol off the grid. */
  altKey: boolean;
}

/** Zoom (screen px per point) for "show me this device": 9 pt letters at 18 px. */
const FOCUS_ZOOM = 2;

/** Gestures whose moves are applied once per frame (see onPointerMove). */
const COALESCED = new Set<Gesture['kind']>([
  'handle',
  'markupMove',
  'markupHandle',
  'device',
  'groupMove',
  'connectionOffset',
]);

export function Viewer({ sheet }: { sheet: Sheet }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(hostRef);
  const view = useUiStore((s) => s.views[sheet.id]);
  const tool = useUiStore((s) => s.tool);
  const draftLength = useUiStore((s) => s.draft.length);
  const fitRequest = useUiStore((s) => s.fitRequest);
  const textEdit = useUiStore((s) => s.textEdit);
  // Keep the hint current.
  useUiStore((s) => s.markupKind);
  useUiStore((s) => s.activeSymbolId);
  useUiStore((s) => s.placingDeviceId);
  useUiStore((s) => s.connectFromId);
  useUiStore((s) => s.placingBatch);
  useUiStore((s) => s.activeCableTypeId);
  const [shiftHeld, setShiftHeld] = useState(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lastPointerType, setLastPointerType] = useState('mouse');

  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);

  const getView = useCallback(() => useUiStore.getState().views[sheet.id], [sheet.id]);
  const setView = useCallback((v: View) => useUiStore.getState().setView(sheet.id, v), [sheet.id]);

  // Fit the sheet when first shown, and whenever "Fit" is requested. While the view is
  // still that fit (no zoom or pan since), it fits again when the drawing area changes
  // size (a panel folds, the window resizes), so the sheet stays snug.
  const lastFit = useRef(fitRequest);
  const fitted = useRef<View | null>(null);
  useEffect(() => {
    if (size.width === 0) return;
    const now = getView();
    if (!now || lastFit.current !== fitRequest || (fitted.current && now === fitted.current)) {
      lastFit.current = fitRequest;
      const v = fitView(sheet, size, 16);
      fitted.current = v;
      setView(v);
    }
  }, [sheet, size, fitRequest, getView, setView]);

  // Center on a device when asked (e.g. from the label check), zoomed in enough to read it.
  const focusRequest = useUiStore((s) => s.focusRequest);
  const lastFocus = useRef(0);
  useEffect(() => {
    if (size.width === 0 || !focusRequest || focusRequest.sheetId !== sheet.id) return;
    if (lastFocus.current === focusRequest.n) return;
    lastFocus.current = focusRequest.n;
    const zoom = clampZoom(Math.max(getView()?.zoom ?? 0, FOCUS_ZOOM));
    const { at } = focusRequest;
    setView({ zoom, x: size.width / 2 - at.x * zoom, y: size.height / 2 - at.y * zoom });
  }, [sheet.id, size, focusRequest, getView, setView]);

  // Track modifier keys for snapping and Space-to-pan.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftHeld(true);
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement)) {
        setSpaceHeld(true);
        e.preventDefault();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftHeld(false);
      if (e.code === 'Space') setSpaceHeld(false);
    };
    const blur = () => {
      setShiftHeld(false);
      setSpaceHeld(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  const localPoint = (e: { clientX: number; clientY: number }): Point => {
    const r = hostRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  // Wheel and Safari trackpad gestures need non-passive native listeners.
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = getView();
      if (!v) return;
      const anchor = localPoint(e);
      if (e.ctrlKey || e.metaKey) {
        // Trackpad pinch (Chrome/Firefox/Edge send it as ctrl+wheel) or Ctrl/Cmd+wheel.
        setView(zoomAt(v, Math.exp(-e.deltaY * 0.01), anchor));
      } else if (isMouseWheel(e)) {
        const step = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
        setView(zoomAt(v, Math.exp(-step * 0.002), anchor));
      } else {
        setView(panBy(v, -e.deltaX, -e.deltaY));
      }
    };
    // Desktop Safari reports trackpad pinch as proprietary "gesture" events.
    let gestureStart: { view: View; anchor: Point } | null = null;
    type SafariGesture = Event & { scale: number; clientX: number; clientY: number };
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      const v = getView();
      if (v && pointers.current.size === 0)
        gestureStart = { view: v, anchor: localPoint(e as SafariGesture) };
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      if (!gestureStart || pointers.current.size > 0) return;
      const { view: v0, anchor } = gestureStart;
      setView(zoomAt(v0, (e as SafariGesture).scale, anchor));
    };
    const onGestureEnd = (e: Event) => {
      e.preventDefault();
      gestureStart = null;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('gesturestart', onGestureStart);
    el.addEventListener('gesturechange', onGestureChange);
    el.addEventListener('gestureend', onGestureEnd);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('gesturestart', onGestureStart);
      el.removeEventListener('gesturechange', onGestureChange);
      el.removeEventListener('gestureend', onGestureEnd);
    };
  }, [getView, setView]);

  const startPinch = () => {
    const [p1, p2] = [...pointers.current.values()];
    const v = getView();
    if (!v || !p1 || !p2) return;
    pendingMove.current = null; // a second finger turns the drag into a pinch
    endHandleDrag();
    gesture.current = {
      kind: 'pinch',
      startView: v,
      startMid: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 },
      startDist: Math.hypot(p2.x - p1.x, p2.y - p1.y),
    };
  };

  /** Which measurement dot (if any) is under this screen point and may be dragged right now. */
  const grabbableHandle = (
    screen: Point,
    pointerType: string,
  ): { id: string; index: number } | null => {
    const ui = useUiStore.getState();
    const v = getView();
    if (!v || ui.draft.length > 0) return null;
    const tol = (HIT_PX[pointerType] ?? 8) / v.zoom;
    const p = screenToSheet(v, screen);
    const list = editableShapes(sheet.id);
    if (ui.tool === 'select') {
      const hit = pickShape(list, p, tol);
      return hit?.part === 'handle' ? { id: hit.id, index: hit.index } : null;
    }
    // With the Cable tool, a device is where the next run starts, even when the
    // run just finished (still selected) ends on it: don't grab its end instead.
    if (ui.tool === 'cable' && pickDevice(devicesOn(sheet.id), p, tol * 1.5)) return null;
    const selected = list.find((m) => m.id === ui.selectedId);
    if (!selected) return null;
    const index = hitHandle(selected.points, p, tol);
    return index >= 0 ? { id: selected.id, index } : null;
  };

  const endHandleDrag = () => {
    const kind = gesture.current?.kind;
    if (kind === 'handle' || kind === 'markupHandle') useUiStore.getState().setLoupe(null);
  };

  /** The selected markup on this sheet, if any. */
  const selectedMarkup = (): Markup | undefined => {
    const id = useUiStore.getState().selectedId;
    return id ? markupsOn(sheet.id).find((m) => m.id === id) : undefined;
  };

  /**
   * Pressing on the selected markup: a dot reshapes it; its body moves it
   * (Select tool only). Unselected markups never drag, so a big cloud or
   * highlight can't get in the way of panning.
   */
  const markupGesture = (e: React.PointerEvent, screen: Point, v: View): Gesture | null => {
    const ui = useUiStore.getState();
    const m = selectedMarkup();
    if (!m || ui.draft.length > 0) return null;
    const tol = (HIT_PX[e.pointerType] ?? 8) / v.zoom;
    const p = screenToSheet(v, screen);
    const index = hitHandle(markupHandles(m), p, tol);
    const fixed = index >= 0 ? fixedPointForHandle(m, index) : null;
    if (fixed) {
      return {
        kind: 'markupHandle',
        pointerId: e.pointerId,
        start: screen,
        original: m,
        index,
        fixed,
        moved: false,
        threshold: e.pointerType === 'touch' ? 4 : 2,
      };
    }
    if (ui.tool === 'select' && hitMarkup(m, p, tol)) {
      return {
        kind: 'markupMove',
        pointerId: e.pointerId,
        start: screen,
        original: m,
        moved: false,
        threshold: e.pointerType === 'touch' ? 10 : 4,
      };
    }
    return null;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button === 2) return;
    const v = getView();
    if (!v) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setLastPointerType(e.pointerType);
    const p = localPoint(e);
    pointers.current.set(e.pointerId, p);

    if (pointers.current.size >= 2) {
      // A second finger means pan/zoom: drop the stroke the first finger had begun.
      if (gesture.current?.kind === 'stroke') endStroke(false);
      startPinch();
      return;
    }
    // A press while typing text just closes the text box (it saves on blur); it never draws.
    const forcePan = e.button === 1 || spaceHeld || useUiStore.getState().textEdit !== null;
    const threshold = e.pointerType === 'touch' ? 10 : 4;
    // The pen draws where other tools pan.
    if (!forcePan && tool === 'markup' && useUiStore.getState().markupKind === 'pen') {
      const start = screenToSheet(v, p);
      gesture.current = { kind: 'stroke', pointerId: e.pointerId, points: [start] };
      useUiStore.getState().setDraft([start]);
      return;
    }
    // Shift+click with Select adds to (or takes from) the selection on release: no dragging.
    const toggling = tool === 'select' && e.shiftKey;
    if (!forcePan && tool === 'select' && !toggling) {
      const tol = (HIT_PX[e.pointerType] ?? 8) / v.zoom;
      // Pressing on any part of a group drags the whole group.
      const ui = useUiStore.getState();
      const under = ui.selectedIds.length > 1 ? pickAny(screenToSheet(v, p), tol) : null;
      const picked = under && ui.selectedIds.includes(under) ? selectionItems() : null;
      // A frame in the group brings the boxes inside it.
      const group = picked && withFrameBoxes(picked);
      if (group) {
        gesture.current = {
          kind: 'groupMove',
          pointerId: e.pointerId,
          start: p,
          original: group,
          moved: false,
          threshold,
        };
        return;
      }
      // A box on a schematic page drags like a one-item group.
      const block = pickBlock(blocksOn(sheet.id), screenToSheet(v, p), tol, pageScale(sheet.id));
      if (block) {
        useUiStore.getState().select(block.id);
        gesture.current = {
          kind: 'groupMove',
          pointerId: e.pointerId,
          start: p,
          original: { ...NO_ITEMS, blocks: [block] },
          moved: false,
          threshold,
        };
        return;
      }
      // A frame's title or border drags the frame and every box in it.
      const frame = isSchematic(sheet) ? pickFrameAt(sheet.id, screenToSheet(v, p), tol) : null;
      if (frame) {
        useUiStore.getState().select(frame.id);
        gesture.current = {
          kind: 'groupMove',
          pointerId: e.pointerId,
          start: p,
          original: withFrameBoxes({ ...NO_ITEMS, frames: [frame] }),
          moved: false,
          threshold,
        };
        return;
      }
      // The selected connection's middle leg drags sideways, to untangle lines.
      const leg = selectedConnectionLeg(screenToSheet(v, p), tol);
      if (leg) {
        gesture.current = {
          kind: 'connectionOffset',
          pointerId: e.pointerId,
          start: p,
          connectionId: leg.id,
          base: leg.base,
          moved: false,
          threshold,
        };
        return;
      }
      const device = pickDevice(devicesOn(sheet.id), screenToSheet(v, p), tol);
      if (device) {
        useUiStore.getState().select(device.id);
        gesture.current = {
          kind: 'device',
          pointerId: e.pointerId,
          start: p,
          deviceId: device.id,
          startPos: device.position,
          moved: false,
          threshold,
        };
        return;
      }
    }
    const mg =
      forcePan || toggling || (tool !== 'select' && tool !== 'markup')
        ? null
        : markupGesture(e, p, v);
    if (mg) {
      gesture.current = mg;
      return;
    }
    const handle = forcePan || toggling ? null : grabbableHandle(p, e.pointerType);
    if (handle) {
      useUiStore.getState().select(handle.id);
      gesture.current = {
        kind: 'handle',
        pointerId: e.pointerId,
        start: p,
        measurementId: handle.id,
        index: handle.index,
        moved: false,
        threshold: e.pointerType === 'touch' ? 4 : 2,
      };
      return;
    }
    gesture.current = {
      kind: 'press',
      pointerId: e.pointerId,
      start: p,
      startView: v,
      moved: false,
      panOnly: forcePan,
      threshold,
    };
  };

  const dragHandle = (g: Extract<Gesture, { kind: 'handle' }>, screen: Point, shift: boolean) => {
    const v = getView();
    const run = cableRun(g.measurementId);
    if (v && run) {
      dragCablePoint(g, run, screen, shift, v);
      return;
    }
    const m = measurementsOn(sheet.id).find((x) => x.id === g.measurementId);
    if (!v || !m) return;
    if (!g.moved) {
      if (Math.hypot(screen.x - g.start.x, screen.y - g.start.y) <= g.threshold) return;
      g.moved = true;
      useProjectStore.getState().checkpoint(); // the whole drag is one undo step
    }
    // Shift snaps against the neighbouring point.
    const n = m.points.length;
    const closed = m.kind === 'area';
    const neighbour = g.index > 0 ? m.points[g.index - 1] : closed ? m.points[n - 1] : m.points[1];
    const p = constrain(neighbour, screenToSheet(v, screen), shift);
    useProjectStore.getState().moveMeasurementPoint(m.id, g.index, p, true);
    const points = m.points.map((q, i) => (i === g.index ? p : q));
    useUiStore.getState().setLoupe({ screen, sheet: p, points, closed });
  };

  /** Drag a corner of a cable run. Ends snap onto devices (and attach to them on release). */
  const dragCablePoint = (
    g: Extract<Gesture, { kind: 'handle' }>,
    run: CableRun,
    screen: Point,
    shift: boolean,
    v: View,
  ) => {
    if (!g.moved) {
      if (Math.hypot(screen.x - g.start.x, screen.y - g.start.y) <= g.threshold) return;
      g.moved = true;
      useProjectStore.getState().checkpoint(); // the whole drag is one undo step
    }
    const n = run.points.length;
    const isEnd = g.index === 0 || g.index === n - 1;
    const raw = screenToSheet(v, screen);
    const device = isEnd
      ? pickDevice(devicesOn(sheet.id), raw, (HIT_PX[lastPointerType] ?? 8) / v.zoom)
      : null;
    const neighbour = g.index > 0 ? run.points[g.index - 1] : run.points[1];
    const p = device ? { ...device.position } : constrain(neighbour, raw, shift);
    useProjectStore.getState().moveCableRunPoint(run.id, g.index, p, true);
    const points = run.points.map((q, i) => (i === g.index ? p : q));
    useUiStore.getState().setLoupe({ screen, sheet: p, points, closed: false });
  };

  // Dragging a point, markup or device updates at most once per screen refresh.
  // Touch and Apple Pencil can report far more often than that (up to 240 times a
  // second), and redrawing for each report made dragging laggy on iPad.
  const pendingMove = useRef<MoveInput | null>(null);
  const moveFrame = useRef(0);

  const flushMove = () => {
    if (moveFrame.current) cancelAnimationFrame(moveFrame.current);
    moveFrame.current = 0;
    const m = pendingMove.current;
    pendingMove.current = null;
    if (m) applyMove(m);
  };

  // A pen stroke keeps every position the device reports (smooth curves), but redraws its
  // preview at most once per screen refresh.
  const strokeFrame = useRef(0);

  const extendStroke = (g: Extract<Gesture, { kind: 'stroke' }>, e: React.PointerEvent) => {
    const v = getView();
    if (!v) return;
    // Browsers batch fast movement into one event; the in-between positions make curves smooth.
    const batched = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const ev of batched.length ? batched : [e.nativeEvent]) {
      g.points.push(screenToSheet(v, localPoint(ev)));
    }
    if (!strokeFrame.current) {
      strokeFrame.current = requestAnimationFrame(() => {
        strokeFrame.current = 0;
        if (gesture.current === g) useUiStore.getState().setDraft(g.points.slice());
      });
    }
  };

  /** Finish (save) or drop the stroke being drawn. */
  const endStroke = (save: boolean) => {
    const g = gesture.current;
    if (g?.kind !== 'stroke') return;
    cancelAnimationFrame(strokeFrame.current);
    strokeFrame.current = 0;
    gesture.current = null;
    useUiStore.getState().setDraft([]);
    const v = getView();
    if (save && v) finishPenStroke(sheet.id, g.points, v.zoom);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const stroke = gesture.current;
    if (stroke?.kind === 'stroke' && stroke.pointerId === e.pointerId) {
      extendStroke(stroke, e);
      return;
    }
    const input: MoveInput = {
      p: localPoint(e),
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
    };
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, input.p);
    const g = gesture.current;
    if (g && COALESCED.has(g.kind) && 'pointerId' in g && g.pointerId === e.pointerId) {
      pendingMove.current = input;
      if (!moveFrame.current) moveFrame.current = requestAnimationFrame(flushMove);
      return;
    }
    applyMove(input);
  };

  const applyMove = (e: MoveInput) => {
    const p = e.p;
    const v = getView();
    if (!v) return;
    const g = gesture.current;

    if (g?.kind === 'pinch' && pointers.current.size >= 2) {
      const [p1, p2] = [...pointers.current.values()];
      const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      setView(
        pinchView(g.startView, g.startMid, g.startDist, mid, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
      );
      return;
    }
    if (g?.kind === 'handle' && g.pointerId === e.pointerId) {
      dragHandle(g, p, e.shiftKey);
      return;
    }
    if ((g?.kind === 'markupMove' || g?.kind === 'markupHandle') && g.pointerId === e.pointerId) {
      if (!g.moved) {
        if (Math.hypot(p.x - g.start.x, p.y - g.start.y) <= g.threshold) return;
        g.moved = true;
        useProjectStore.getState().checkpoint(); // the whole drag is one undo step
      }
      const store = useProjectStore.getState();
      if (g.kind === 'markupMove') {
        const dx = (p.x - g.start.x) / v.zoom;
        const dy = (p.y - g.start.y) / v.zoom;
        store.editMarkup(g.original.id, () => translateMarkup(g.original, dx, dy), true);
      } else {
        // Shift: lines snap to 0/45/90°, boxes stay square.
        const target = constrainMarkupEnd(
          g.original.kind,
          g.fixed,
          screenToSheet(v, p),
          e.shiftKey,
        );
        const next = reshapeMarkup(g.original, g.index, target, g.fixed);
        store.editMarkup(g.original.id, () => next, true);
        const outline = markupOutline(next);
        const sheetPt = markupHandles(next).reduce((best, q) =>
          Math.hypot(q.x - target.x, q.y - target.y) <
          Math.hypot(best.x - target.x, best.y - target.y)
            ? q
            : best,
        );
        useUiStore.getState().setLoupe({ screen: p, sheet: sheetPt, ...outline });
      }
      return;
    }
    if (g?.kind === 'device' && g.pointerId === e.pointerId) {
      if (!g.moved) {
        if (Math.hypot(p.x - g.start.x, p.y - g.start.y) <= g.threshold) return;
        g.moved = true;
        useProjectStore.getState().checkpoint(); // the whole move is one undo step
      }
      const to = {
        x: g.startPos.x + (p.x - g.start.x) / v.zoom,
        y: g.startPos.y + (p.y - g.start.y) / v.zoom,
      };
      useProjectStore.getState().moveDevice(g.deviceId, snapDevicePoint(to, e.altKey), true);
      return;
    }
    if (g?.kind === 'connectionOffset' && g.pointerId === e.pointerId) {
      if (!g.moved) {
        if (Math.hypot(p.x - g.start.x, p.y - g.start.y) <= g.threshold) return;
        g.moved = true;
        useProjectStore.getState().checkpoint(); // the whole drag is one undo step
      }
      const offset = offsetThrough(g.base, screenToSheet(v, p));
      if (offset !== null) {
        useProjectStore
          .getState()
          .updateConnection(g.connectionId, { offset: Math.round(offset * 10) / 10 }, true);
      }
      return;
    }
    if (g?.kind === 'groupMove' && g.pointerId === e.pointerId) {
      if (!g.moved) {
        if (Math.hypot(p.x - g.start.x, p.y - g.start.y) <= g.threshold) return;
        g.moved = true;
        useProjectStore.getState().checkpoint(); // the whole move is one undo step
      }
      const d = snapOffset(
        g.original,
        { x: (p.x - g.start.x) / v.zoom, y: (p.y - g.start.y) / v.zoom },
        e.altKey,
      );
      useProjectStore.getState().moveItems(g.original, d.x, d.y, true);
      return;
    }
    if (g?.kind === 'press' && g.pointerId === e.pointerId) {
      const dx = p.x - g.start.x;
      const dy = p.y - g.start.y;
      if (!g.moved && Math.hypot(dx, dy) > g.threshold) g.moved = true;
      if (g.moved) setView(panBy(g.startView, dx, dy));
    }
    // Rubber-band preview follows the mouse/pen (touch has no hover).
    if (e.pointerType !== 'touch') {
      const at = screenToSheet(v, p);
      setHoverPoint(sheet.id, at); // where Cmd/Ctrl+V pastes
      if (DRAWING_TOOLS.includes(tool)) useUiStore.getState().setCursor(at);
    }
  };

  const endPointer = (e: React.PointerEvent, cancelled: boolean) => {
    flushMove(); // land the last drag position before finishing the gesture
    const g = gesture.current;
    pointers.current.delete(e.pointerId);
    if (g?.kind === 'stroke' && g.pointerId === e.pointerId) {
      endStroke(!cancelled);
      return;
    }
    if (g?.kind === 'handle' && g.pointerId === e.pointerId) {
      endHandleDrag();
      gesture.current = null;
      // A cable end dropped on (or dragged off) a device attaches to (or leaves) it.
      const run = g.moved ? cableRun(g.measurementId) : undefined;
      if (run) {
        const devices = useProjectStore.getState().project?.devices ?? [];
        useProjectStore
          .getState()
          .updateCableRun(run.id, attachments(run.points, devices, sheet.id), true);
      }
      return;
    }
    if (g?.kind === 'connectionOffset' && g.pointerId === e.pointerId) {
      gesture.current = null;
      return;
    }
    if ((g?.kind === 'device' || g?.kind === 'groupMove') && g.pointerId === e.pointerId) {
      gesture.current = null;
      // Boxes dropped inside a room or rack frame join it.
      if (g.kind === 'groupMove' && g.moved && !cancelled) settleIntoFrames(g.original);
      // A group pressed but not dragged: a plain click picks just that one item.
      if (g.kind === 'groupMove' && !g.moved && !cancelled) {
        const v = getView();
        const tol = (HIT_PX[e.pointerType] ?? 8) / (v?.zoom ?? 1);
        useUiStore.getState().select(v ? pickAny(screenToSheet(v, localPoint(e)), tol) : null);
      }
      return;
    }
    if ((g?.kind === 'markupMove' || g?.kind === 'markupHandle') && g.pointerId === e.pointerId) {
      endHandleDrag();
      gesture.current = null;
      return;
    }
    if (g?.kind === 'press' && g.pointerId === e.pointerId) {
      gesture.current = null;
      const v = getView();
      if (cancelled || g.moved || g.panOnly || !v) return;
      const sheetPt = screenToSheet(v, localPoint(e));
      const tol = (HIT_PX[e.pointerType] ?? 8) / v.zoom;
      if (tool === 'select') {
        const id = pickAny(sheetPt, tol);
        // Shift+click adds to or takes from the selection; Shift+click on empty plan keeps it.
        if (e.shiftKey) {
          if (id) useUiStore.getState().toggleSelected(id);
        } else {
          useUiStore.getState().select(id);
        }
        return;
      }
      if (tool === 'markup') {
        handleMarkupClick(sheetPt, e.shiftKey, tol * 1.5);
        return;
      }
      if (tool === 'cable' && isSchematic(sheet)) {
        const id = handleConnectClick(sheetPt, tol);
        if (id) useUiStore.getState().select(id);
        return;
      }
      if (tool === 'symbol') {
        if (isSchematic(sheet)) placeOnSchematic(sheetPt, e.altKey);
        else placeSymbol(sheetPt, e.altKey);
        return;
      }
      handleToolClick(sheetPt, e.shiftKey, tol * 1.5);
      if (e.pointerType === 'touch')
        useUiStore.getState().setCursor(constrainPoint(sheetPt, false));
    } else if (g?.kind === 'pinch') {
      // One finger left after a pinch: keep panning smoothly from here, never place a point.
      const [id, p] = [...pointers.current.entries()][0] ?? [];
      const v = getView();
      gesture.current =
        id !== undefined && p && v
          ? {
              kind: 'press',
              pointerId: id,
              start: p,
              startView: v,
              moved: true,
              panOnly: true,
              threshold: 0,
            }
          : null;
    }
  };

  /**
   * The selected connection, when `p` is on its middle leg (the one a drag
   * moves), with its path as if it had no offset.
   */
  const selectedConnectionLeg = (p: Point, tol: number): { id: string; base: Point[] } | null => {
    const id = useUiStore.getState().selectedId;
    const { connections, routes, flags } = connectionsOn(sheet.id);
    const c = connections.find((x) => x.id === id);
    const path = c && routes.get(c.id);
    // Only a plain elbow has a middle leg to drag; a detour around boxes routes itself,
    // and a line to another page ends at its flag.
    if (!c || !path || path.length !== 4) return null;
    if (flags.some((f) => f.connection.id === c.id)) return null;
    if (pickConnection([c], new Map([[c.id, path.slice(1, 3)]]), p, tol) === null) return null;
    const proj = useProjectStore.getState().project!;
    const base = pageConnections(
      {
        connections: proj.connections.map((x) => (x.id === c.id ? { ...x, offset: 0 } : x)),
        schematicBlocks: proj.schematicBlocks,
        sheets: proj.sheets,
      },
      sheet.id,
      pageScale(sheet.id),
    ).routes.get(c.id);
    return base ? { id: c.id, base } : null;
  };

  /** What a Select click picks, in order: a device, a measurement or cable run, a markup. */
  const pickAny = (sheetPt: Point, tol: number): string | null => {
    const block = pickBlock(blocksOn(sheet.id), sheetPt, tol, pageScale(sheet.id));
    if (block) return block.id;
    const { connections, routes, flags } = connectionsOn(sheet.id);
    const flag = pickFlag(flags, sheetPt);
    if (flag) return flag.connection.id;
    const line = pickConnection(connections, routes, sheetPt, tol);
    if (line) return line.id;
    const frame = isSchematic(sheet) ? pickFrameAt(sheet.id, sheetPt, tol) : null;
    if (frame) return frame.id;
    const device = pickDevice(devicesOn(sheet.id), sheetPt, tol);
    const hit = device ? null : pickShape(editableShapes(sheet.id), sheetPt, tol);
    const markup = device || hit ? null : pickMarkup(markupsOn(sheet.id), sheetPt, tol);
    return device?.id ?? hit?.id ?? markup?.id ?? null;
  };

  /**
   * Double-click with Select, picking in the same order as a click: a device, cable run or
   * markup shows its details (unfolding the side panel if needed); a text markup or callout
   * opens its text for editing in place instead.
   */
  const openAt = (screen: Point) => {
    const v = getView();
    if (!v) return;
    const tol = (HIT_PX[lastPointerType] ?? 8) / v.zoom;
    const sheetPt = screenToSheet(v, screen);
    const ui = useUiStore.getState();
    const { connections, routes, flags } = connectionsOn(sheet.id);
    // A flag leads to the other page, with its line selected there.
    const flag = pickFlag(flags, sheetPt);
    if (flag) {
      ui.setActiveSheet(flag.far.sheetId);
      ui.select(flag.connection.id);
      ui.revealDetails();
      return;
    }
    const picked =
      pickBlock(blocksOn(sheet.id), sheetPt, tol, pageScale(sheet.id)) ??
      pickConnection(connections, routes, sheetPt, tol) ??
      pickFrameAt(sheet.id, sheetPt, tol);
    if (picked) {
      ui.select(picked.id);
      ui.revealDetails();
      return;
    }
    const device = pickDevice(devicesOn(sheet.id), sheetPt, tol);
    const hit = device ? null : pickShape(editableShapes(sheet.id), sheetPt, tol);
    if (device || (hit && cableRun(hit.id))) {
      ui.select((device ?? hit)!.id);
      ui.revealDetails();
      return;
    }
    if (hit) return; // a measurement: its numbers are on the plan and in the Measure tab
    const m = pickMarkup(markupsOn(sheet.id), sheetPt, tol);
    if (!m) return;
    ui.select(m.id);
    if (m.kind === 'text' || m.kind === 'callout') {
      ui.setTextEdit({ sheetId: sheet.id, position: m.position, markupId: m.id, text: m.text });
    } else {
      ui.revealDetails();
    }
  };

  const touch = lastPointerType === 'touch';
  const showDraftActions = isMultiPointTool(tool) && draftLength > 0;
  const canFinish = draftLength >= (MIN_POINTS[tool] ?? Infinity);
  const cursorClass = spaceHeld || tool === 'select' ? 'cursor-grab' : 'cursor-crosshair';

  return (
    <div
      ref={hostRef}
      className={`viewer ${cursorClass}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endPointer(e, false)}
      onPointerCancel={(e) => endPointer(e, true)}
      onPointerLeave={(e) => {
        setHoverPoint(sheet.id, null);
        if (e.pointerType !== 'touch') useUiStore.getState().setCursor(null);
      }}
      onDoubleClick={(e) => {
        if (isMultiPointTool(tool)) finishDraft();
        else if (tool === 'select' && !e.shiftKey) openAt(localPoint(e));
      }}
      onContextMenu={(e) => e.preventDefault()}
      onDragOver={(e) => {
        // A device or toolbox item dragged from the side panel onto a schematic page.
        if (!isSchematic(sheet) || !isPanelDrag(e)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={(e) => {
        if (!isSchematic(sheet) || !isPanelDrag(e)) return;
        e.preventDefault();
        e.stopPropagation();
        const v = getView();
        if (!v) return;
        const at = screenToSheet(v, localPoint(e));
        const deviceId = e.dataTransfer.getData(DRAG_DEVICE);
        const symbolId = e.dataTransfer.getData(DRAG_SYMBOL);
        if (deviceId) placeDeviceBlock(deviceId, at, e.altKey);
        else if (symbolId) placeGear(symbolId, at, e.altKey);
        useUiStore.getState().pickPlacingDevice(null);
      }}
    >
      {view && size.width > 0 && (
        <>
          {isSchematic(sheet) ? (
            <PaperLayer sheet={sheet} view={view} />
          ) : (
            <PdfLayer sheet={sheet} view={view} size={size} onBusyChange={setBusy} />
          )}
          <GridLayer sheet={sheet} view={view} size={size} />
          <OverlayLayer sheet={sheet} view={view} size={size} shiftHeld={shiftHeld} />
          <LoupeHost view={view} />
          {textEdit && textEdit.sheetId === sheet.id && (
            <TextEditor key={textEdit.markupId ?? 'new'} edit={textEdit} view={view} />
          )}
        </>
      )}
      <div className="viewer-hint">{toolHint(tool, draftLength, touch)}</div>
      {showDraftActions && (
        // Buttons for touch (and anyone who prefers them over double-click / Enter).
        <div
          className="draft-actions"
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <button onClick={() => undoDraftPoint()}>Undo point</button>
          <button onClick={() => useUiStore.getState().setDraft([])}>Cancel</button>
          <button className="primary" disabled={!canFinish} onClick={() => finishDraft()}>
            Finish
          </button>
        </div>
      )}
      {busy && <div className="viewer-busy">Rendering…</div>}
      <ZoomPill />
      {!sheet.scale && tool !== 'calibrate' && !isSchematic(sheet) && <ScaleBanner />}
    </div>
  );
}

function isPanelDrag(e: React.DragEvent): boolean {
  const types = e.dataTransfer.types;
  return types.includes(DRAG_DEVICE) || types.includes(DRAG_SYMBOL);
}

/**
 * The magnifier, in its own component so that moving it re-draws only itself,
 * not the whole drawing area.
 */
function LoupeHost({ view }: { view: View }) {
  const loupe = useUiStore((s) => s.loupe);
  return loupe ? <Loupe loupe={loupe} view={view} color={COLORS.selected} /> : null;
}

/**
 * Zoom controls floating in the bottom-right corner of the drawing.
 */
function ZoomPill() {
  const zoom = useUiStore((s) => (s.activeSheetId ? s.views[s.activeSheetId]?.zoom : undefined));
  const requestFit = useUiStore((s) => s.requestFit);
  return (
    <div
      className="viewer-zoom"
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <button onClick={() => zoomActiveBy(1 / 1.25)} aria-label="Zoom out" title="Zoom out (−)">
        <MinusIcon />
      </button>
      <span className="zoom-readout">{zoom ? `${Math.round(zoomPercent(zoom))}%` : '—'}</span>
      <button onClick={() => zoomActiveBy(1.25)} aria-label="Zoom in" title="Zoom in (+)">
        <PlusIcon />
      </button>
      <button onClick={requestFit} title="Fit sheet to window (0)">
        Fit
      </button>
    </div>
  );
}

/** First step on any sheet: set the scale. Shown until it's set. */
function ScaleBanner() {
  const setTool = useUiStore((s) => s.setTool);
  return (
    <div
      className="scale-banner"
      role="status"
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <span>
        <strong>Set this sheet's scale first.</strong> Lengths and cable footage need it.
      </span>
      <button className="primary" onClick={() => setTool('calibrate')}>
        Calibrate
      </button>
      <span className="panel-note">or pick a preset in the Scale panel</span>
    </div>
  );
}
