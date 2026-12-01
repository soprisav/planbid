/**
 * Cable footage math. Pure functions; all real lengths in inches.
 *
 *   each run  = path × (1 + slack%) + end allowance
 *   total     = each run × quantity (parallel cables pulled together)
 *
 * The end allowance (drops, service loops) is a fixed amount per cable, so
 * it isn't inflated by the slack percentage.
 */

import { polylineLength, type Point } from './geometry';

export interface CableFootage {
  /** Measured path length, in real inches. */
  path: number;
  /** One cable: path plus slack plus end allowance, in real inches. */
  each: number;
  /** All cables on this run (each × quantity), in real inches. */
  total: number;
}

export interface CableAllowances {
  slackPercent: number;
  endAllowanceFt: number;
  quantity: number;
}

export function cableFootage(
  points: readonly Point[],
  realInchesPerPoint: number,
  { slackPercent, endAllowanceFt, quantity }: CableAllowances,
): CableFootage {
  const path = polylineLength(points) * realInchesPerPoint;
  const each = path * (1 + Math.max(0, slackPercent) / 100) + Math.max(0, endAllowanceFt) * 12;
  return { path, each, total: each * Math.max(0, quantity) };
}

/** Whole feet, rounded up (you can't buy part of a foot of cable), with thousands separators. */
export function formatFeetRoundedUp(inches: number): string {
  const ft = Math.ceil(inches / 12 - 1e-9);
  return `${ft.toLocaleString('en-US')}'`;
}
