/**
 * Markup panel. With the Markup tool: choose what to draw and its style.
 * With a markup selected: change its color, weight, size or text, or delete it.
 * Style changes are remembered for the next markup you draw.
 */

import { useState } from 'react';
import { HIGHLIGHT_OPACITY, MARKUP_LABEL } from '../model/markup';
import type { Markup, MarkupKind } from '../model/types';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { colorFor } from '../tools/markupTool';

const KINDS: { kind: MarkupKind; key?: string; icon: React.ReactNode }[] = [
  {
    kind: 'cloud',
    key: 'K',
    icon: (
      <path d="M5 15a3 3 0 0 1 0-6 3 3 0 0 1 4-3 3 3 0 0 1 6 0 3 3 0 0 1 4 3 3 3 0 0 1 0 6 3 3 0 0 1-4 3 3 3 0 0 1-6 0 3 3 0 0 1-4-3z" />
    ),
  },
  { kind: 'arrow', icon: <path d="M4 20 19 5M11 5h8v8" /> },
  { kind: 'line', icon: <path d="M4 20 20 4" /> },
  { kind: 'rect', icon: <rect x="4" y="6" width="16" height="12" /> },
  { kind: 'text', key: 'T', icon: <path d="M5 6V4h14v2M12 4v16M9 20h6" /> },
  {
    kind: 'highlight',
    key: 'H',
    icon: <rect x="3" y="8" width="18" height="8" fill="#fcc419" stroke="none" />,
  },
];

/** Line colors: readable on white paper and distinct from each other. */
const MARKUP_COLORS = ['#e03131', '#1971c2', '#2f9e44', '#f08c00', '#ae3ec9', '#212529'];
const HIGHLIGHT_COLORS = ['#fcc419', '#8ce99a', '#74c0fc', '#faa2c1'];
/** Line weights in points on paper. */
const WIDTHS = [
  { value: 0.75, label: 'Thin' },
  { value: 1.5, label: 'Medium' },
  { value: 3, label: 'Thick' },
];
/** Text sizes in points on paper. */
const FONT_SIZES = [8, 12, 18, 24];

export function MarkupPanel() {
  const tool = useUiStore((s) => s.tool);
  const selectedId = useUiStore((s) => s.selectedId);
  const selected = useProjectStore((s) => s.project?.markups.find((m) => m.id === selectedId));
  if (tool === 'markup') return <DrawPanel />;
  if (tool === 'select' && selected) return <SelectedPanel key={selected.id} m={selected} />;
  return null;
}

function DrawPanel() {
  const kind = useUiStore((s) => s.markupKind);
  const pick = useUiStore((s) => s.pickMarkupKind);
  const d = useUiStore((s) => s.markupDefaults);
  const setDefaults = useUiStore((s) => s.setMarkupDefaults);

  return (
    <section className="panel">
      <div className="panel-title">Markup</div>
      <div className="markup-kinds" role="radiogroup" aria-label="Markup type">
        {KINDS.map((k) => (
          <button
            key={k.kind}
            role="radio"
            aria-checked={kind === k.kind}
            className={kind === k.kind ? 'active' : ''}
            onClick={() => pick(k.kind)}
            title={`${MARKUP_LABEL[k.kind]}${k.key ? ` (${k.key})` : ''}`}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {k.icon}
            </svg>
            {MARKUP_LABEL[k.kind]}
          </button>
        ))}
      </div>
      <StyleControls
        kind={kind}
        color={colorFor(kind, d)}
        width={d.width}
        fontSize={d.fontSize}
        onChange={setDefaults}
      />
    </section>
  );
}

function SelectedPanel({ m }: { m: Markup }) {
  const remove = useProjectStore((s) => s.removeMarkup);
  const select = useUiStore((s) => s.select);
  const setDefaults = useUiStore((s) => s.setMarkupDefaults);
  const edit = useEditMarkup(m);
  return (
    <section className="panel device-panel">
      <div className="panel-title">Selected markup</div>
      <div className="device-name">{MARKUP_LABEL[m.kind]}</div>
      {m.kind === 'text' && <TextField m={m} />}
      <StyleControls
        kind={m.kind}
        color={m.style.stroke}
        width={m.style.strokeWidth}
        fontSize={m.kind === 'text' ? m.fontSize : 12}
        onChange={(patch) => {
          edit(patch);
          setDefaults(patch);
        }}
      />
      <div className="device-actions">
        <span className="panel-note">
          Drag to move{m.kind === 'text' ? ' · double-click to edit' : ' · drag a dot to reshape'}
        </span>
        <button
          className="device-delete"
          onClick={() => {
            remove(m.id);
            select(null);
          }}
        >
          Delete
        </button>
      </div>
    </section>
  );
}

interface StylePatch {
  color?: string;
  highlightColor?: string;
  width?: number;
  fontSize?: number;
}

/** Apply a style patch to a markup (one undo step), if there is one. */
function useEditMarkup(m: Markup | undefined) {
  const editMarkup = useProjectStore((s) => s.editMarkup);
  return (patch: StylePatch) => {
    if (!m) return;
    editMarkup(m.id, (cur) => {
      const color = cur.kind === 'highlight' ? patch.highlightColor : patch.color;
      let next = cur;
      if (color && color !== cur.style.stroke) {
        next = {
          ...next,
          style: {
            ...next.style,
            stroke: color,
            fill: cur.kind === 'highlight' ? color : undefined,
          },
        };
      }
      if (patch.width !== undefined && cur.kind !== 'text' && cur.kind !== 'highlight') {
        if (patch.width !== cur.style.strokeWidth)
          next = { ...next, style: { ...next.style, strokeWidth: patch.width } };
      }
      if (patch.fontSize !== undefined && next.kind === 'text' && patch.fontSize !== next.fontSize)
        next = { ...next, fontSize: patch.fontSize };
      return next;
    });
  };
}

function StyleControls({
  kind,
  color,
  width,
  fontSize,
  onChange,
}: {
  kind: MarkupKind;
  color: string;
  width: number;
  fontSize: number;
  onChange: (patch: StylePatch) => void;
}) {
  const highlight = kind === 'highlight';
  const colors = highlight ? HIGHLIGHT_COLORS : MARKUP_COLORS;
  return (
    <>
      <div className="swatches" role="radiogroup" aria-label="Color">
        {colors.map((c) => (
          <button
            key={c}
            role="radio"
            aria-checked={c === color}
            aria-label={c}
            className={`swatch ${c === color ? 'active' : ''}`}
            style={{ background: c, opacity: highlight ? HIGHLIGHT_OPACITY * 2 : 1 }}
            onClick={() => onChange(highlight ? { highlightColor: c } : { color: c })}
          />
        ))}
      </div>
      {kind === 'text' ? (
        <div className="segmented" role="radiogroup" aria-label="Text size">
          {FONT_SIZES.map((s) => (
            <button
              key={s}
              role="radio"
              aria-checked={s === fontSize}
              className={s === fontSize ? 'active' : ''}
              onClick={() => onChange({ fontSize: s })}
              title={`${s} pt on paper`}
            >
              {s} pt
            </button>
          ))}
        </div>
      ) : (
        !highlight && (
          <div className="segmented" role="radiogroup" aria-label="Line weight">
            {WIDTHS.map((w) => (
              <button
                key={w.value}
                role="radio"
                aria-checked={w.value === width}
                className={w.value === width ? 'active' : ''}
                onClick={() => onChange({ width: w.value })}
                title={`${w.value} pt on paper`}
              >
                {w.label}
              </button>
            ))}
          </div>
        )
      )}
    </>
  );
}

/** The text of a text markup; saves when you leave the box (one undo step). */
function TextField({ m }: { m: Extract<Markup, { kind: 'text' }> }) {
  const editMarkup = useProjectStore((s) => s.editMarkup);
  const [draft, setDraft] = useState(m.text);
  const [last, setLast] = useState(m.text);
  if (m.text !== last) {
    setLast(m.text);
    setDraft(m.text);
  }
  return (
    <label className="field">
      Text
      <textarea
        rows={3}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          const text = draft.replace(/\s+$/, '');
          if (text.trim() && text !== m.text)
            editMarkup(m.id, (cur) => (cur.kind === 'text' ? { ...cur, text } : cur));
          else setDraft(m.text);
        }}
      />
    </label>
  );
}
