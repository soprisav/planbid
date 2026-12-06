/** How a device's tag line reads on the plan, in the PDF and in the takeoff. */

import type { Device } from './types';

/** Size in inches as written on the plan: 85", 65.5". */
export function formatSize(inches: number): string {
  return `${Math.round(inches * 10) / 10}"`;
}

/** The line under a device: its tag, then ×quantity and size when there are any. */
export function deviceTagText(d: Pick<Device, 'tag' | 'quantity' | 'size'>): string {
  let text = d.tag;
  if (d.quantity > 1) text += ` ×${d.quantity}`;
  if (d.size) text += ` · ${formatSize(d.size)}`;
  return text;
}
