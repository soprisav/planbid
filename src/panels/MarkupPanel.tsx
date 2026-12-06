/**
 * Markup panel. With the Markup tool: choose what to draw and its style.
 * With a markup selected: change its color, weight, line style, fill, opacity, size or text,
 * or delete it.
 * Style changes are remembered for the next markup you draw.
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  applyStylePatch,
  DEFAULT_FILL_OPACITY,
  hasText,
  HIGHLIGHT_OPACITY,
  isFillableKind,
  isLinedKind,
  MARKUP_LABEL,
  type MarkupStylePatch,
} from '../model/markup';
import type { ArrowHeads, LineDash, Markup, MarkupKind } from '../model/types';
import { useProjectStore } from '../store/projectStore';
import { useUiStore, type MarkupDefaults } from '../store/uiStore';
import { useRevealDetails } from './useRevealDetails';

/** `short` labels a button where the full name doesn't fit. */
const KINDS: { kind: MarkupKind; key?: string; short?: string; icon: React.ReactNode }[] = [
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
  { kind: 'ellipse', icon: <ellipse cx="12" cy="12" rx="8.5" ry="6" /> },
  { kind: 'text', key: 'T', icon: <path d="M5 6V4h14v2M12 4v16M9 20h6" /> },
  {
    kind: 'callout',
    // A note box with a leader arrow down to the left.
    icon: <path d="M9 4h12v8H9zM9 12l-5 7M4 19l.4-4.2M4 19l4-1.6" />,
  },
  {
    kind: 'highlight',
    key: 'H',
    icon: <rect x="3" y="8" width="18" height="8" fill="#fcc419" stroke="none" />,
  },
  {
    kind: 'polycloud',
    short: 'Poly cloud',
    // A cloud around an L shape (made with cloudPolygonPath).
    icon: (
      <path d="M4 4a2 2 0 0 1 4 0 2 2 0 0 1 4 0 2 2 0 0 1 0 4 2 2 0 0 1 0 4 2 2 0 0 1 4 0 2 2 0 0 1 4 0 2 2 0 0 1 0 4 2 2 0 0 1 0 4 2 2 0 0 1-4 0 2 2 0 0 1-4 0 2 2 0 0 1-4 0 2 2 0 0 1-4 0 2 2 0 0 1 0-4 2 2 0 0 1 0-4 2 2 0 0 1 0-4 2 2 0 0 1 0-4z" />
    ),
  },
  {
    kind: 'pen',
    key: 'F',
    // A freehand squiggle.
    icon: <path d="M3 17c2-5 4-8 6-8s1 6 3 6 3-9 5-9 2 4 4 4" />,
  },
];

/** Line colors: readable on white paper and distinct from each other. */
const MARKUP_COLORS = ['#e03131', '#1971c2', '#2f9e44', '#f08c00', '#ae3ec9', '#212529'];
const HIGHLIGHT_COLORS = ['#fcc419', '#8ce99a', '#74c0fc', '#faa2c1'];
/** Fills: white (to mask part of the plan) plus the line colors. */
const FILL_COLORS = ['#ffffff', ...MARKUP_COLORS];
/** Line weights in points on paper. */
const WIDTHS = [
  { value: 0.75, label: 'Thin' },
  { value: 1.5, label: 'Medium' },
  { value: 3, label: 'Thick' },
];
/** Text sizes in points on paper. */
const FONT_SIZES = [8, 12, 18, 24];

const DASHES: { value: LineDash; label: string; dash?: string }[] = [
  { value: 'solid', label: 'Solid' },
  { value: 'dashed', label: 'Dashed', dash: '5 3' },
  { value: 'dotted', label: 'Dotted', dash: '0 4' },
];

const HEADS: { value: ArrowHeads; label: string; path: string }[] = [
  { value: 'end', label: 'Head at the end', path: 'M3 6h20M18 2l5 4-5 4' },
  { value: 'both', label: 'Heads at both ends', path: 'M3 6h20M18 2l5 4-5 4M8 2 3 6l5 4' },
  { value: 'none', label: 'No heads (plain line)', path: 'M3 6h20' },
];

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
            {k.short ?? MARKUP_LABEL[k.kind]}
          </button>
        ))}
      </div>
      <StyleControls kind={kind} v={d} onChange={setDefaults} />
    </section>
  );
}

/** A markup's style in the same shape as the panel's defaults, so one set of controls shows both. */
function styleValues(m: Markup, d: MarkupDefaults): MarkupDefaults {
  const st = m.style;
  return {
    ...d,
    color: st.stroke,
    highlightColor: st.stroke,
    width: st.strokeWidth,
    fontSize: hasText(m.kind) ? (m as Extract<Markup, { fontSize: number }>).fontSize : d.fontSize,
    fill: m.kind === 'highlight' ? null : (st.fill ?? null),
    fillOpacity: st.fillOpacity ?? DEFAULT_FILL_OPACITY,
    opacity: st.opacity,
    highlightOpacity: st.opacity,
    dash: st.dash ?? 'solid',
    heads: st.heads ?? 'end',
    bold: !!st.bold,
    boxed: !!st.boxed,
  };
}

function SelectedPanel({ m }: { m: Markup }) {
  const sectionRef = useRevealDetails<HTMLElement>();
  const remove = useProjectStore((s) => s.removeMarkup);
  const editMarkup = useProjectStore((s) => s.editMarkup);
  const select = useUiStore((s) => s.select);
  const d = useUiStore((s) => s.markupDefaults);
  const setDefaults = useUiStore((s) => s.setMarkupDefaults);
  return (
    <section ref={sectionRef} className="panel device-panel">
      <div className="panel-title">Selected markup</div>
      <div className="device-name">{MARKUP_LABEL[m.kind]}</div>
      {(m.kind === 'text' || m.kind === 'callout') && <TextField m={m} />}
      <StyleControls
        kind={m.kind}
        v={styleValues(m, d)}
        onChange={(patch) => {
          // One undo step per change; the next markup you draw gets the same style.
          editMarkup(m.id, (cur) => applyStylePatch(cur, patch));
          setDefaults(patch);
        }}
      />
      <div className="device-actions">
        <span className="panel-note">
          Drag to move
          {hasText(m.kind)
            ? ' · double-click to edit'
            : m.kind === 'pen'
              ? ''
              : ' · drag a dot to reshape'}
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

function StyleControls({
  kind,
  v,
  onChange,
}: {
  kind: MarkupKind;
  v: MarkupDefaults;
  onChange: (patch: MarkupStylePatch) => void;
}) {
  const highlight = kind === 'highlight';
  const color = highlight ? v.highlightColor : v.color;
  const setColor = (c: string) => onChange(highlight ? { highlightColor: c } : { color: c });
  return (
    <div className="style-rows">
      <StyleRow label="Color">
        <Swatches
          colors={highlight ? HIGHLIGHT_COLORS : MARKUP_COLORS}
          value={color}
          onPick={setColor}
          label="Color"
          see={highlight ? HIGHLIGHT_OPACITY * 2 : 1}
        />
      </StyleRow>

      {isLinedKind(kind) && (
        <>
          <StyleRow label="Weight">
            <div className="segmented" role="radiogroup" aria-label="Line weight">
              {WIDTHS.map((w) => (
                <button
                  key={w.value}
                  role="radio"
                  aria-checked={w.value === v.width}
                  className={w.value === v.width ? 'active' : ''}
                  onClick={() => onChange({ width: w.value })}
                  title={`${w.value} pt on paper`}
                >
                  {w.label}
                </button>
              ))}
            </div>
            <NumberInput
              value={v.width}
              min={0.25}
              max={20}
              step={0.25}
              unit="pt"
              label="Line weight in points"
              onCommit={(width) => onChange({ width })}
            />
          </StyleRow>
          <StyleRow label="Line">
            <div className="segmented" role="radiogroup" aria-label="Line style">
              {DASHES.map((o) => (
                <button
                  key={o.value}
                  role="radio"
                  aria-checked={v.dash === o.value}
                  aria-label={o.label}
                  title={o.label}
                  className={v.dash === o.value ? 'active' : ''}
                  onClick={() => onChange({ dash: o.value })}
                >
                  <svg className="style-preview" viewBox="0 0 30 8" aria-hidden="true">
                    <path
                      d="M2 4h26"
                      strokeDasharray={o.dash}
                      strokeLinecap={o.value === 'dotted' ? 'round' : 'butt'}
                    />
                  </svg>
                </button>
              ))}
            </div>
          </StyleRow>
        </>
      )}

      {kind === 'arrow' && (
        <StyleRow label="Heads">
          <div className="segmented" role="radiogroup" aria-label="Arrowheads">
            {HEADS.map((o) => (
              <button
                key={o.value}
                role="radio"
                aria-checked={v.heads === o.value}
                aria-label={o.label}
                title={o.label}
                className={v.heads === o.value ? 'active' : ''}
                onClick={() => onChange({ heads: o.value })}
              >
                <svg className="style-preview" viewBox="0 0 26 12" aria-hidden="true">
                  <path d={o.path} />
                </svg>
              </button>
            ))}
          </div>
        </StyleRow>
      )}

      {isFillableKind(kind) && (
        <StyleRow label="Fill">
          <Swatches
            colors={FILL_COLORS}
            value={v.fill}
            onPick={(fill) => onChange({ fill })}
            onNone={() => onChange({ fill: null })}
            label="Fill"
          />
          {v.fill && (
            <Slider
              label="Fill opacity"
              value={v.fillOpacity}
              min={0.05}
              onCommit={(fillOpacity) => onChange({ fillOpacity })}
            />
          )}
        </StyleRow>
      )}

      {hasText(kind) && (
        <>
          <StyleRow label="Size">
            <div className="segmented" role="radiogroup" aria-label="Text size">
              {FONT_SIZES.map((s) => (
                <button
                  key={s}
                  role="radio"
                  aria-checked={s === v.fontSize}
                  className={s === v.fontSize ? 'active' : ''}
                  onClick={() => onChange({ fontSize: s })}
                  title={`${s} pt on paper`}
                >
                  {s}
                </button>
              ))}
            </div>
            <NumberInput
              value={v.fontSize}
              min={4}
              max={96}
              step={1}
              unit="pt"
              label="Text size in points"
              onCommit={(fontSize) => onChange({ fontSize })}
            />
          </StyleRow>
          <StyleRow label="Style">
            <div className="style-toggles">
              <button
                aria-pressed={v.bold}
                className={v.bold ? 'active' : ''}
                onClick={() => onChange({ bold: !v.bold })}
                title="Bold text"
              >
                <strong>B</strong> Bold
              </button>
              {kind === 'text' && (
                <button
                  aria-pressed={v.boxed}
                  className={v.boxed ? 'active' : ''}
                  onClick={() => onChange({ boxed: !v.boxed })}
                  title="A white box with a border behind the text, so it reads on a busy plan"
                >
                  <svg
                    className="ui-icon"
                    width="14"
                    height="14"
                    viewBox="0 0 16 16"
                    aria-hidden="true"
                  >
                    <rect
                      x="1.5"
                      y="3.5"
                      width="13"
                      height="9"
                      rx="1"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                    />
                  </svg>
                  Box
                </button>
              )}
            </div>
          </StyleRow>
        </>
      )}

      <StyleRow label="Opacity">
        <Slider
          label="Opacity"
          value={highlight ? v.highlightOpacity : v.opacity}
          min={0.1}
          onCommit={(o) => onChange(highlight ? { highlightOpacity: o } : { opacity: o })}
        />
      </StyleRow>
    </div>
  );
}

function StyleRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="style-row">
      <span className="style-label">{label}</span>
      <div className="style-control">{children}</div>
    </div>
  );
}

/** Preset swatches, an optional "none", and a custom color from the system picker. */
function Swatches({
  colors,
  value,
  onPick,
  onNone,
  label,
  see = 1,
}: {
  colors: string[];
  value: string | null;
  onPick: (c: string) => void;
  onNone?: () => void;
  label: string;
  /** Swatch opacity, to hint that a color goes on see-through. */
  see?: number;
}) {
  const lower = value?.toLowerCase() ?? null;
  const custom = lower !== null && !colors.includes(lower);
  return (
    <div className="swatches" role="radiogroup" aria-label={label}>
      {onNone && (
        <button
          role="radio"
          aria-checked={value === null}
          aria-label="None"
          title="None"
          className={`swatch swatch-none ${value === null ? 'active' : ''}`}
          onClick={onNone}
        />
      )}
      {colors.map((c) => (
        <button
          key={c}
          role="radio"
          aria-checked={c === lower}
          aria-label={c}
          title={c}
          className={`swatch ${c === lower ? 'active' : ''}`}
          style={{ background: c, opacity: see }}
          onClick={() => onPick(c)}
        />
      ))}
      <ColorPicker value={custom ? lower : null} fallback={lower ?? '#e03131'} onCommit={onPick} />
    </div>
  );
}

/**
 * The "any color" swatch: opens the system color picker. Saved when the picker closes (the
 * native change event), not on every drag, so it's one undo step.
 */
function ColorPicker({
  value,
  fallback,
  onCommit,
}: {
  value: string | null;
  fallback: string;
  onCommit: (c: string) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const commit = useRef(onCommit);
  useLayoutEffect(() => {
    commit.current = onCommit;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onChange = () => commit.current(el.value.toLowerCase());
    el.addEventListener('change', onChange);
    return () => el.removeEventListener('change', onChange);
  }, []);
  return (
    <label
      className={`swatch swatch-custom ${value ? 'active' : ''}`}
      style={value ? { background: value } : undefined}
      title="Any color…"
    >
      <input ref={ref} type="color" aria-label="Any color" defaultValue={value ?? fallback} />
    </label>
  );
}

/** 0–1 as a 10–100% slider. Shows the value while dragging; saves when you let go. */
function Slider({
  label,
  value,
  min,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  onCommit: (v: number) => void;
}) {
  const [draft, setDraft] = useState<number | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const commit = useRef(onCommit);
  useLayoutEffect(() => {
    commit.current = onCommit;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onChange = () => {
      commit.current(Number(el.value) / 100);
      setDraft(null);
    };
    el.addEventListener('change', onChange);
    return () => el.removeEventListener('change', onChange);
  }, []);
  const shown = draft ?? value;
  return (
    <div className="style-slider">
      <input
        ref={ref}
        type="range"
        aria-label={label}
        min={Math.round(min * 100)}
        max={100}
        step={5}
        value={Math.round(shown * 100)}
        onChange={(e) => setDraft(Number(e.target.value) / 100)}
      />
      <span className="style-value">{Math.round(shown * 100)}%</span>
    </div>
  );
}

/** A small number box; saves on Enter or when you leave it. */
function NumberInput({
  value,
  min,
  max,
  step,
  unit,
  label,
  onCommit,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  label: string;
  onCommit: (v: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const save = () => {
    if (draft === null) return;
    const n = Number(draft);
    if (Number.isFinite(n) && n > 0) onCommit(Math.min(max, Math.max(min, n)));
    setDraft(null);
  };
  return (
    <label className="style-number" title={label}>
      <input
        type="number"
        inputMode="decimal"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={draft ?? String(value)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') save();
          if (e.key === 'Escape') setDraft(null);
        }}
      />
      {unit}
    </label>
  );
}

/** The text of a text markup; saves when you leave the box (one undo step). */
function TextField({ m }: { m: Extract<Markup, { kind: 'text' | 'callout' }> }) {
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
            editMarkup(m.id, (cur) =>
              cur.kind === 'text' || cur.kind === 'callout' ? { ...cur, text } : cur,
            );
          else setDraft(m.text);
        }}
      />
    </label>
  );
}
