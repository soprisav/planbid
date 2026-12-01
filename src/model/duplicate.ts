/**
 * Copies of devices and markups (Cmd/Ctrl+D). Pure: the caller adds the
 * result to the project and selects it.
 */

import type { Point } from '../core/geometry';
import { nextTag } from '../symbols/tags';
import { newId } from './factories';
import { translateMarkup } from './markup';
import type { Device, Markup } from './types';

/**
 * A copy of `d`, shifted by `offset`, with the next free tag in the same
 * series ("SPK-03" → the next SPK number). Letters, room, system, product and
 * notes carry over; cable runs don't (a copy starts unconnected).
 */
export function duplicateDevice(
  d: Device,
  existingTags: readonly string[],
  fallbackPrefix: string,
  offset: Point,
): Device {
  const prefix = /^([A-Z0-9]+)-\d+$/.exec(d.tag)?.[1] ?? fallbackPrefix;
  return {
    ...d,
    id: newId(),
    position: { x: d.position.x + offset.x, y: d.position.y + offset.y },
    tag: nextTag(prefix, existingTags),
    attrs: { ...d.attrs },
    custom: { ...d.custom },
    productRef: d.productRef ? { ...d.productRef } : null,
  };
}

/** A copy of `m` with a new id, shifted by `offset`. */
export function duplicateMarkup(m: Markup, offset: Point): Markup {
  return { ...translateMarkup(m, offset.x, offset.y), id: newId(), style: { ...m.style } };
}

/**
 * How far an arrow key moves things: 1 screen pixel, 10 with Shift, turned
 * into sheet points at the current zoom (so a nudge looks the same at any zoom).
 */
export function nudgeOffset(key: string, shift: boolean, zoom: number): Point | null {
  const step = (shift ? 10 : 1) / zoom;
  switch (key) {
    case 'ArrowLeft':
      return { x: -step, y: 0 };
    case 'ArrowRight':
      return { x: step, y: 0 };
    case 'ArrowUp':
      return { x: 0, y: -step };
    case 'ArrowDown':
      return { x: 0, y: step };
    default:
      return null;
  }
}
