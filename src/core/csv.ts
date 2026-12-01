/** CSV writing (RFC 4180), ready for Excel and Numbers. Pure; no DOM. */

export type Cell = string | number | null | undefined;

function cell(v: Cell): string {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'number' ? (Number.isFinite(v) ? String(v) : '') : v;
  // Quote anything with a comma, quote, newline, or leading/trailing space.
  // Prefix formula-like text so spreadsheets don't execute it (CSV injection).
  const safe = /^[=+\-@\t\r]/.test(s) && typeof v === 'string' ? `'${s}` : s;
  return /[",\r\n]|^\s|\s$/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Rows to CSV text. Starts with a byte-order mark so Excel reads UTF-8 (×, –, ″) correctly. */
export function toCsv(columns: readonly string[], rows: readonly (readonly Cell[])[]): string {
  return '﻿' + [columns, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
