/**
 * The sheet viewer: owns zoom/pan input and stacks the PDF and markup layers.
 *
 * Input model (same on mouse, trackpad, touch and Apple Pencil):
 * - Drag (any tool) pans. A click/tap that doesn't move places a point.
 * - Two fingers pinch-zoom and pan.
 * - Trackpad pinch / Ctrl+wheel zooms; mouse wheel zooms; trackpad two-finger scroll pans.
 * - Middle mouse button or Space+drag always pans.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Point } from '../core/geometry';
import {
  fitView,
  panBy,
  pinchView,
  screenToSheet,
  zoomAt,
  type Size,
  type View,
} from '../core/viewport';
import type { Sheet } from '../model/types';
import { useUiStore } from '../store/uiStore';
import { constrainPoint, handleToolClick, toolHint } from '../tools/pointTools';
import { OverlayLayer } from './OverlayLayer';
import { PdfLayer } from './PdfLayer';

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
  | { kind: 'pinch'; startView: View; startMid: Point; startDist: number };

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

export function Viewer({ sheet }: { sheet: Sheet }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(hostRef);
  const view = useUiStore((s) => s.views[sheet.id]);
  const tool = useUiStore((s) => s.tool);
  const draftLength = useUiStore((s) => s.draft.length);
  const fitRequest = useUiStore((s) => s.fitRequest);
  const [shiftHeld, setShiftHeld] = useState(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lastPointerType, setLastPointerType] = useState('mouse');

  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);

  const getView = useCallback(() => useUiStore.getState().views[sheet.id], [sheet.id]);
  const setView = useCallback((v: View) => useUiStore.getState().setView(sheet.id, v), [sheet.id]);

  // Fit the sheet when first shown, and whenever "Fit" is requested.
  const lastFit = useRef(fitRequest);
  useEffect(() => {
    if (size.width === 0) return;
    if (!getView() || lastFit.current !== fitRequest) {
      lastFit.current = fitRequest;
      setView(fitView(sheet, size));
    }
  }, [sheet, size, fitRequest, getView, setView]);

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
    gesture.current = {
      kind: 'pinch',
      startView: v,
      startMid: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 },
      startDist: Math.hypot(p2.x - p1.x, p2.y - p1.y),
    };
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
      startPinch();
      return;
    }
    gesture.current = {
      kind: 'press',
      pointerId: e.pointerId,
      start: p,
      startView: v,
      moved: false,
      panOnly: tool === 'pan' || e.button === 1 || spaceHeld,
      threshold: e.pointerType === 'touch' ? 10 : 4,
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const p = localPoint(e);
    const v = getView();
    if (!v) return;
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, p);
    const g = gesture.current;

    if (g?.kind === 'pinch' && pointers.current.size >= 2) {
      const [p1, p2] = [...pointers.current.values()];
      const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      setView(
        pinchView(g.startView, g.startMid, g.startDist, mid, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
      );
      return;
    }
    if (g?.kind === 'press' && g.pointerId === e.pointerId) {
      const dx = p.x - g.start.x;
      const dy = p.y - g.start.y;
      if (!g.moved && Math.hypot(dx, dy) > g.threshold) g.moved = true;
      if (g.moved) setView(panBy(g.startView, dx, dy));
    }
    // Rubber-band preview follows the mouse/pen (touch has no hover).
    if (e.pointerType !== 'touch' && tool !== 'pan') {
      useUiStore.getState().setCursor(screenToSheet(v, p));
    }
  };

  const endPointer = (e: React.PointerEvent, cancelled: boolean) => {
    const g = gesture.current;
    pointers.current.delete(e.pointerId);
    if (g?.kind === 'press' && g.pointerId === e.pointerId) {
      gesture.current = null;
      const v = getView();
      if (!cancelled && !g.moved && !g.panOnly && v) {
        const sheetPt = screenToSheet(v, localPoint(e));
        handleToolClick(sheetPt, e.shiftKey);
        if (e.pointerType === 'touch')
          useUiStore.getState().setCursor(constrainPoint(sheetPt, false));
      }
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

  const cursorClass = spaceHeld || tool === 'pan' ? 'cursor-grab' : 'cursor-crosshair';

  return (
    <div
      ref={hostRef}
      className={`viewer ${cursorClass}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endPointer(e, false)}
      onPointerCancel={(e) => endPointer(e, true)}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'touch') useUiStore.getState().setCursor(null);
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {view && size.width > 0 && (
        <>
          <PdfLayer sheet={sheet} view={view} size={size} onBusyChange={setBusy} />
          <OverlayLayer sheet={sheet} view={view} size={size} shiftHeld={shiftHeld} />
        </>
      )}
      <div className="viewer-hint">{toolHint(tool, draftLength, lastPointerType === 'touch')}</div>
      {busy && <div className="viewer-busy">Rendering…</div>}
    </div>
  );
}
