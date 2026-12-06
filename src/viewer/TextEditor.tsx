/**
 * The box you type into when placing or editing a text markup. It's a plain
 * HTML textarea laid over the sheet, so typing, the iPad keyboard and
 * dictation all work normally. Enter saves, Shift+Enter starts a new line,
 * Esc cancels; clicking elsewhere saves.
 */

import { useLayoutEffect, useRef } from 'react';
import { TEXT_LINE_HEIGHT } from '../core/shapes';
import { sheetToScreen, type View } from '../core/viewport';
import { useProjectStore } from '../store/projectStore';
import { useUiStore, type TextEdit } from '../store/uiStore';
import { commitTextEdit } from '../tools/markupTool';

/** Never show the editor smaller than this, even zoomed far out, so you can read what you type. */
const MIN_EDITOR_FONT_PX = 13;

export function TextEditor({ edit, view }: { edit: TextEdit; view: View }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const markup = useProjectStore((s) =>
    edit.markupId ? s.project?.markups.find((m) => m.id === edit.markupId) : undefined,
  );
  const defaults = useUiStore((s) => s.markupDefaults);
  const fontSize =
    markup?.kind === 'text' || markup?.kind === 'callout' ? markup.fontSize : defaults.fontSize;
  const color = markup ? markup.style.stroke : defaults.color;
  const bold = markup ? !!markup.style.bold : defaults.bold;
  const px = Math.max(MIN_EDITOR_FONT_PX, fontSize * view.zoom);
  const at = sheetToScreen(view, edit.position);

  // Focus immediately (inside the tap that opened it, so the iPad keyboard appears).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  // Grow to fit the text.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight}px`;
    el.style.width = '0px';
    el.style.width = `${Math.max(px * 6, el.scrollWidth + px)}px`;
  }, [edit.text, px]);

  return (
    <textarea
      ref={ref}
      className="text-editor"
      aria-label="Text"
      placeholder="Type…"
      wrap="off"
      value={edit.text}
      style={{
        left: at.x,
        top: at.y,
        fontSize: px,
        lineHeight: TEXT_LINE_HEIGHT,
        fontWeight: bold ? 700 : 400,
        color,
      }}
      onChange={(e) => useUiStore.getState().setTextEdit({ ...edit, text: e.target.value })}
      onBlur={commitTextEdit}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          commitTextEdit();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          useUiStore.getState().setTextEdit(null);
        }
      }}
      // Keep the viewer from treating taps in the box as clicks on the sheet.
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    />
  );
}
