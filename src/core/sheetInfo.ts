/**
 * Sheet recognition: read a plan sheet's title block from its text and work out
 * the sheet number ("A-100", "A.2.001"), the title ("REFLECTED CEILING LIGHTING
 * PLAN") and what kind of sheet it is (floor plan, RCP, power, ...).
 *
 * Heuristic, tuned on real plan sets:
 * - The sheet number is the largest text in the title-block corner that looks
 *   like a sheet number.
 * - The title is the next-largest text right next to it, ignoring grid bubbles
 *   (single characters), revision dates and labels like "Sheet #:".
 *
 * Pure and dependency-free (runs in the browser, in tests and in Node scripts).
 */

export interface TextItem {
  str: string;
  /** Position as a fraction of the sheet's width/height (0..1), y pointing down. */
  x: number;
  y: number;
  /** Font size in points. */
  size: number;
}

export type SheetTag =
  | 'floor-plan'
  | 'rcp'
  | 'lighting'
  | 'power'
  | 'low-voltage'
  | 'fire-alarm'
  | 'electrical'
  | 'mechanical'
  | 'plumbing'
  | 'structural'
  | 'site'
  | 'roof'
  | 'demolition'
  | 'finish'
  | 'elevation'
  | 'section'
  | 'detail'
  | 'schedule'
  | 'general'
  | 'no-text';

export interface SheetInfo {
  number: string | null;
  title: string | null;
  tags: SheetTag[];
}

/** A1, A-100, A.2.001, E1.01, FP-101, T-001, M-050, ID-2.1 ... */
const SHEET_NUMBER = /^[A-Z]{1,3}[-.\s]?\d{1,3}(?:[.-]\d{1,3}){0,2}[A-Za-z]?$/;
/** Text that sits in title blocks but is never the title. */
const NOT_TITLE =
  /^(sheet\b|drawing title|drawn|checked|date|scale|project|job|no\.?$|rev|issued|copyright|\d)/i;
const HAS_DATE = /\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/;

/**
 * Where to look for the title block: the far bottom-right corner first, then a
 * wider area. (Detail callout bubbles like "C6" can be bigger than the sheet
 * number but sit outside the title block.)
 */
const NEAR_CORNER = 0.8;
const CORNER = 0.6;

export function analyzeSheetText(items: readonly TextItem[]): SheetInfo {
  const clean = items
    .map((t) => ({ ...t, str: t.str.replace(/\s+/g, ' ').trim() }))
    .filter((t) => t.str.length > 0 && t.size > 0);
  if (clean.length < 3) return { number: null, title: null, tags: ['no-text'] };

  const corner = clean.filter((t) => t.x >= CORNER && t.y >= CORNER);
  // A sheet number is drawn noticeably larger than ordinary notes.
  const typical = median(clean.map((t) => t.size));
  const biggestNumber = (min: number) =>
    corner
      .filter(
        (t) => t.x >= min && t.y >= min && SHEET_NUMBER.test(t.str) && t.size >= typical * 1.6,
      )
      .sort((a, b) => b.size - a.size || b.y - a.y || b.x - a.x)[0];
  const num = biggestNumber(NEAR_CORNER) ?? biggestNumber(CORNER);
  if (!num) {
    // Very little text and no title block: almost certainly a scanned image.
    const tags: SheetTag[] = clean.length < 20 ? ['no-text'] : [];
    return { number: null, title: null, tags };
  }

  // Title candidates: near the number, smaller than it, real words.
  const near = corner.filter(
    (t) =>
      t !== num &&
      Math.abs(t.x - num.x) < 0.12 &&
      Math.abs(t.y - num.y) < 0.09 &&
      t.size < num.size * 0.95 &&
      t.size > Math.max(typical * 1.15, num.size * 0.25) &&
      /[A-Za-z]{2}/.test(t.str) &&
      !NOT_TITLE.test(t.str) &&
      !HAS_DATE.test(t.str) &&
      !SHEET_NUMBER.test(t.str),
  );
  let title: string | null = null;
  if (near.length) {
    const top = Math.max(...near.map((t) => t.size));
    const lines = near
      .filter((t) => t.size >= top * 0.9)
      .sort((a, b) => a.y - b.y || a.x - b.x)
      .map((t) => t.str);
    title = dedupe(lines).join(' ').replace(/\s+/g, ' ').trim() || null;
  }

  const number = num.str.replace(/\s+/g, '');
  return { number, title, tags: classify(number, title) };
}

function dedupe(lines: string[]): string[] {
  return lines.filter((l, i) => lines.indexOf(l) === i);
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? 0;
}

const TITLE_RULES: [RegExp, SheetTag][] = [
  [/REFLECTED CEILING|\bRCP\b|CEILING PLAN/, 'rcp'],
  [/\bLIGHTING\b/, 'lighting'],
  [/\bPOWER\b|RECEPTACLE/, 'power'],
  [
    /LOW[- ]VOLTAGE|TECHNOLOGY|TELECOM|\bDATA\b|AUDIO|VIDEO|\bA\/?V\b|SECURITY|COMMUNICATION/,
    'low-voltage',
  ],
  [/FIRE ALARM/, 'fire-alarm'],
  [/ELECTRICAL|\bPANEL\b|ONE[- ]LINE/, 'electrical'],
  [/MECHANICAL|\bHVAC\b|DUCT/, 'mechanical'],
  [/PLUMBING/, 'plumbing'],
  [/STRUCTURAL|FOUNDATION|FRAMING/, 'structural'],
  [/\bSITE\b|TOPOGRAPHY|GRADING/, 'site'],
  [/ROOF PLAN/, 'roof'],
  [/DEMOLITION|\bDEMO\b/, 'demolition'],
  [/FINISH PLAN|FLOOR FINISH/, 'finish'],
  [/ELEVATION/, 'elevation'],
  [/SECTION/, 'section'],
  [/DETAIL/, 'detail'],
  [/SCHEDULE/, 'schedule'],
  [
    /COVER|TITLE SHEET|GENERAL NOTES|\bINDEX\b|CODE|ABBREVIATION|LEGEND|CALCULATION|SPECIFICATION/,
    'general',
  ],
];

/** Sheet-number prefixes by discipline (US National CAD Standard, roughly). */
const PREFIX_RULES: [RegExp, SheetTag][] = [
  [/^E/, 'electrical'],
  [/^(TN|TY|AV)/, 'low-voltage'],
  [/^(FA)/, 'fire-alarm'],
  [/^M/, 'mechanical'],
  [/^P/, 'plumbing'],
  [/^S/, 'structural'],
  [/^(C|L)/, 'site'],
  [/^G/, 'general'],
];

export function classify(number: string | null, title: string | null): SheetTag[] {
  const tags = new Set<SheetTag>();
  const t = (title ?? '').toUpperCase();
  for (const [re, tag] of TITLE_RULES) if (re.test(t)) tags.add(tag);
  // Floor plans: plan views of a floor that aren't one of the specialised plans above.
  const planOfFloor =
    /FLOOR PLAN|CONSTRUCTION PLAN|LEVEL PLAN|FURNITURE PLAN|PARTITION PLAN|\bPLAN\b.*\b(GROUND|FIRST|SECOND|THIRD|LOWER|MAIN|UPPER|BASEMENT|CELLAR)\b|\b(GROUND|FIRST|SECOND|THIRD|LOWER|MAIN|UPPER|BASEMENT|CELLAR)\b.*\bPLAN\b/;
  const specialised = ['rcp', 'roof', 'site', 'demolition', 'finish', 'lighting', 'power'] as const;
  if (planOfFloor.test(t) && !specialised.some((s) => tags.has(s))) tags.add('floor-plan');
  if (number) {
    const prefix = number.toUpperCase();
    for (const [re, tag] of PREFIX_RULES) {
      if (re.test(prefix)) {
        tags.add(tag);
        break;
      }
    }
  }
  return [...tags];
}
