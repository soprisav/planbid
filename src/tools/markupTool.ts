/**
 * Markup tool: clouds, arrows, lines, boxes and highlights take two clicks
 * (start → end, or corner → opposite corner). Text takes one click, then you
 * type. The tool stays active so you can keep drawing.
 */

import type { Point } from '../core/geometry';
import {
  constrainMarkupEnd,
  createCallout,
  createPenMarkup,
  createPolyCloud,
  createTextMarkup,
  createTwoPointMarkup,
  isFillableKind,
  isMeaningful,
  markupStyle,
} from '../model/markup';
import type { Markup, MarkupKind, MarkupStyle } from '../model/types';
import { useProjectStore } from '../store/projectStore';
import { useUiStore, type MarkupDefaults } from '../store/uiStore';

/** Shapes smaller than this (sheet points) are treated as accidental clicks. */
const MIN_SIZE = 1;

/** The style a new markup of this kind gets from the panel's current choices. */
export function styleFromDefaults(kind: MarkupKind, d: MarkupDefaults): MarkupStyle {
  if (kind === 'highlight') {
    return markupStyle('highlight', d.highlightColor, 0, { opacity: d.highlightOpacity });
  }
  const extra: Partial<MarkupStyle> = { opacity: d.opacity };
  if (kind === 'text') {
    if (d.bold) extra.bold = true;
    if (d.boxed) extra.boxed = true;
    return markupStyle('text', d.color, 0, extra);
  }
  if (kind === 'callout' && d.bold) extra.bold = true;
  if (d.dash !== 'solid') extra.dash = d.dash;
  if (kind === 'arrow' && d.heads !== 'end') extra.heads = d.heads;
  if (isFillableKind(kind) && d.fill) {
    extra.fill = d.fill;
    extra.fillOpacity = d.fillOpacity;
  }
  return markupStyle(kind, d.color, d.width, extra);
}

/** The markup that two points would make with the current style (for the preview and commit). */
export function draftMarkup(sheetId: string, a: Point, b: Point, shift: boolean): Markup | null {
  const { markupKind: kind, markupDefaults: d } = useUiStore.getState();
  if (kind === 'text' || kind === 'pen' || kind === 'polycloud') return null;
  // Until the box is placed: an arrow from the cursor to where the callout points.
  if (kind === 'callout') return draftMarkupBetween(sheetId, b, a);
  const end = constrainMarkupEnd(kind, a, b, shift);
  return createTwoPointMarkup(kind, sheetId, a, end, styleFromDefaults(kind, d));
}

/** The callout preview arrow from `from` to `tip`, in the current style. */
export function draftMarkupBetween(sheetId: string, from: Point, tip: Point): Markup | null {
  const d = useUiStore.getState().markupDefaults;
  if (Math.hypot(tip.x - from.x, tip.y - from.y) < MIN_SIZE) return null;
  return createTwoPointMarkup('arrow', sheetId, from, tip, {
    ...styleFromDefaults('callout', d),
    heads: undefined,
  });
}

/**
 * A click with the Markup tool. `closeTolerance` (sheet points) is how near the first corner
 * a click must land to close a polygon cloud.
 */
export function handleMarkupClick(p: Point, shift: boolean, closeTolerance = 0): void {
  const ui = useUiStore.getState();
  const sheetId = ui.activeSheetId;
  if (!sheetId) return;

  if (ui.markupKind === 'text') {
    ui.setTextEdit({ sheetId, position: p, markupId: null, text: '' });
    return;
  }
  if (ui.markupKind === 'pen') return; // the pen draws by dragging (see finishPenStroke)
  if (ui.markupKind === 'polycloud') {
    const draft = ui.draft;
    const first = draft[0];
    if (draft.length >= 3 && Math.hypot(p.x - first.x, p.y - first.y) <= closeTolerance) {
      finishPolyCloud();
      return;
    }
    const last = draft.at(-1);
    const q = last ? constrainMarkupEnd('polycloud', last, p, shift) : p;
    if (last && Math.hypot(q.x - last.x, q.y - last.y) < MIN_SIZE) return; // a double-click
    ui.setDraft([...draft, q]);
    return;
  }
  if (ui.markupKind === 'callout') {
    // First click: where it points. Second: where the note goes, then type.
    if (ui.draft.length === 0) ui.setDraft([p]);
    else {
      const tip = ui.draft[0];
      ui.setDraft([]);
      ui.setTextEdit({ sheetId, position: p, markupId: null, text: '', tip });
    }
    return;
  }
  if (ui.draft.length === 0) {
    ui.setDraft([p]);
    return;
  }
  const a = ui.draft[0];
  const b = constrainMarkupEnd(ui.markupKind, a, p, shift);
  if (!isMeaningful(ui.markupKind, a, b, MIN_SIZE)) return;
  const m = draftMarkup(sheetId, a, p, shift);
  ui.setDraft([]);
  if (!m) return;
  useProjectStore.getState().addMarkup(m);
  ui.select(m.id);
}

/** Close the polygon cloud being drawn (3+ corners). Returns whether it did. */
export function finishPolyCloud(): boolean {
  const ui = useUiStore.getState();
  if (ui.tool !== 'markup' || ui.markupKind !== 'polycloud') return false;
  if (!ui.activeSheetId || ui.draft.length < 3) return false;
  const m = createPolyCloud(
    ui.activeSheetId,
    ui.draft,
    styleFromDefaults('polycloud', ui.markupDefaults),
  );
  ui.setDraft([]);
  useProjectStore.getState().addMarkup(m);
  ui.select(m.id);
  return true;
}

/**
 * The polygon cloud being drawn, through the corners so far and the cursor (for the preview),
 * or null until there are three corners to show.
 */
export function polyCloudPreview(
  sheetId: string,
  draft: Point[],
  cursor: Point | null,
  shift: boolean,
): Markup | null {
  const last = draft.at(-1);
  const points =
    last && cursor ? [...draft, constrainMarkupEnd('polycloud', last, cursor, shift)] : draft;
  if (points.length < 3) return null;
  const style = styleFromDefaults('polycloud', useUiStore.getState().markupDefaults);
  return { id: 'polycloud-preview', sheetId, kind: 'polycloud', style, points };
}

/** The stroke being drawn, as it will look (unthinned), for the live preview. */
export function penPreview(sheetId: string, points: Point[]): Markup | null {
  if (points.length < 2) return null;
  const style = styleFromDefaults('pen', useUiStore.getState().markupDefaults);
  return { id: 'pen-preview', sheetId, kind: 'pen', style, points };
}

/**
 * Save a finished pen stroke (one undo step). Points within a quarter of a screen pixel of the drawn line are
 * dropped, so the saved stroke looks the same but stays small; a tiny stroke is ignored.
 */
export function finishPenStroke(sheetId: string, raw: Point[], zoom: number): void {
  const ui = useUiStore.getState();
  const style = styleFromDefaults('pen', ui.markupDefaults);
  const m = createPenMarkup(sheetId, raw, 0.25 / zoom, 3 / zoom, style);
  // Not selected afterwards: you keep drawing stroke after stroke without a selection box
  // jumping around. Pick Select to change one.
  if (m) useProjectStore.getState().addMarkup(m);
}

/** Save what's in the text box: create, update, or (if emptied) delete the text markup. */
export function commitTextEdit(): void {
  const ui = useUiStore.getState();
  const t = ui.textEdit;
  if (!t) return;
  ui.setTextEdit(null);
  const store = useProjectStore.getState();
  const text = t.text.replace(/\s+$/, '');
  if (t.markupId) {
    if (!text.trim()) {
      store.removeMarkup(t.markupId);
      ui.select(null);
    } else {
      store.editMarkup(t.markupId, (m) =>
        (m.kind === 'text' || m.kind === 'callout') && m.text !== text ? { ...m, text } : m,
      );
    }
    return;
  }
  if (!text.trim()) return;
  const d = ui.markupDefaults;
  const m = t.tip
    ? createCallout(t.sheetId, t.tip, t.position, text, d.fontSize, styleFromDefaults('callout', d))
    : {
        ...createTextMarkup(t.sheetId, t.position, text, d.fontSize, d.color),
        style: styleFromDefaults('text', d),
      };
  store.addMarkup(m);
  ui.select(m.id);
}

export function markupHint(kind: MarkupKind, draftLength: number, touch: boolean): string {
  const click = touch ? 'Tap' : 'Click';
  const shift = touch ? '' : ' · Shift for straight lines';
  const square = touch
    ? ''
    : kind === 'ellipse'
      ? ' · Shift for a circle'
      : ' · Shift for a square';
  switch (kind) {
    case 'text':
      return `${click} where the text goes, then type · Enter to finish`;
    case 'polycloud':
      if (draftLength === 0) return `${click} the first corner`;
      if (draftLength < 3) return `${click} the next corner${shift} · Esc to cancel`;
      return touch
        ? 'Tap the next corner, or the first one to close'
        : 'Click the next corner · click the first one or press Enter to close';
    case 'pen':
      return touch
        ? 'Draw with one finger or the Pencil · two fingers to pan and zoom'
        : 'Drag to draw · Space+drag or scroll to pan';
    case 'callout':
      return draftLength === 0
        ? `${click} where the callout points`
        : `${click} where the note goes, then type · Esc to cancel`;
    case 'line':
    case 'arrow':
      return draftLength === 0
        ? `${click} where the ${kind === 'arrow' ? 'arrow starts' : 'line starts'}`
        : `${click} where it ${kind === 'arrow' ? 'points to' : 'ends'}${shift} · Esc to cancel`;
    default:
      return draftLength === 0
        ? `${click} one corner`
        : `${click} the opposite corner${square} · Esc to cancel`;
  }
}
