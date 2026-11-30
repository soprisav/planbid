/**
 * Formatting and parsing real-world lengths. Internally everything is inches.
 * Imperial only for v1; metric can be added here without touching callers.
 */

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/**
 * Format inches as feet-inches, e.g. 294.5 → `24'-6 1/2"`.
 * Rounds to the nearest 1/denominator inch (default 1/8").
 */
export function formatFeetInches(inches: number, denominator = 8): string {
  const sign = inches < 0 ? '-' : '';
  // Work in whole fractional units to avoid floating-point carry errors.
  const units = Math.round(Math.abs(inches) * denominator);
  const unitsPerFoot = 12 * denominator;
  const feet = Math.floor(units / unitsPerFoot);
  const rem = units - feet * unitsPerFoot;
  const wholeIn = Math.floor(rem / denominator);
  let num = rem - wholeIn * denominator;
  let den = denominator;
  let inchStr = String(wholeIn);
  if (num > 0) {
    const g = gcd(num, den);
    num /= g;
    den /= g;
    inchStr = `${wholeIn} ${num}/${den}`;
  }
  return `${sign}${feet}'-${inchStr}"`;
}

/** Format square inches as square feet, e.g. `1,234.5 sf`. */
export function formatSquareFeet(squareInches: number): string {
  const sf = squareInches / 144;
  return `${sf.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} sf`;
}

/** Format paper inches, used to show distances on uncalibrated sheets. */
export function formatPaperInches(inches: number): string {
  return `${inches.toFixed(2)}" paper`;
}

/** Parse "6", "6.5", "1/2", "6 1/2", "6-1/2" into a number. */
function parseMixedNumber(s: string): number | null {
  const m = /^(\d+(?:\.\d+)?|\.\d+)?(?:(?:\s+|-)?(\d+)\/(\d+))?$/.exec(s.trim());
  if (!m || (m[1] === undefined && m[2] === undefined)) return null;
  const whole = m[1] !== undefined ? parseFloat(m[1]) : 0;
  if (m[2] === undefined) return whole;
  const den = parseInt(m[3], 10);
  if (den === 0) return null;
  // "6.5 1/2" is nonsense; only allow a fraction after a whole number.
  if (m[1] !== undefined && m[1].includes('.')) return null;
  return whole + parseInt(m[2], 10) / den;
}

/**
 * Parse a length typed by a user into inches. Returns null if it can't be read.
 *
 * Accepts: 24'  24'-6"  24' 6 1/2"  24'6"  6"  6 1/2"  1/2"  24.5'  24.5 (feet)
 *          10ft  10 ft 6 in  10 feet 6 inches
 * A bare number with no unit is treated as feet, which matches how plans are dimensioned.
 */
export function parseLength(input: string): number | null {
  let s = input
    .trim()
    .toLowerCase()
    .replace(/[′’‘`]/g, "'")
    .replace(/[″”“]/g, '"')
    .replace(/''/g, '"')
    .replace(/\s*(feet|foot|ft)\b\.?/g, "'")
    .replace(/\s*(inches|inch|in)\b\.?/g, '"');
  if (s === '') return null;

  let feet = 0;
  let inches = 0;
  const footIdx = s.indexOf("'");
  if (footIdx >= 0) {
    const f = parseMixedNumber(s.slice(0, footIdx));
    if (f === null) return null;
    feet = f;
    s = s
      .slice(footIdx + 1)
      .trim()
      .replace(/^-\s*/, '');
    if (s.includes("'")) return null;
    if (s !== '') {
      const inPart = s.endsWith('"') ? s.slice(0, -1) : s;
      const i = parseMixedNumber(inPart);
      if (i === null) return null;
      inches = i;
    }
  } else if (s.endsWith('"')) {
    const i = parseMixedNumber(s.slice(0, -1));
    if (i === null) return null;
    inches = i;
  } else {
    const f = parseMixedNumber(s);
    if (f === null) return null;
    feet = f;
  }
  if (s.indexOf('"') !== s.lastIndexOf('"')) return null;
  return feet * 12 + inches;
}
