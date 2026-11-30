import type { Trade } from '../model/types';

/** Markup colors, shared by the overlay and the magnifier. */
export const COLORS = {
  measure: '#0b6bcb',
  selected: '#e8590c',
  calibrate: '#c2255c',
};

/** Device colors by trade, so AV and electrical read apart at a glance. */
export function tradeColor(trade: Trade): string {
  return trade === 'av' ? '#6741d9' : trade === 'electrical' ? '#d9480f' : '#495057';
}
