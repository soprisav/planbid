import { useEffect, useRef, useState } from 'react';
import { useRecognition } from '../app/sheetRecognition';
import { blockRect, isSchematic, schematicScale } from '../model/schematic';
import type { Sheet, SheetTag } from '../model/types';
import { CloseIcon, PlusIcon } from './Icons';
import { getPage, isRenderCancelled } from '../pdf/pdfjs';
import { enqueueBackground } from '../pdf/queue';
import { releaseCanvas, renderThumbnail } from '../pdf/render';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';

const NO_SHEETS: Sheet[] = [];
const THUMB_PX = 320; // rendered size; shown at ~160 CSS px for sharp retina thumbnails

/** Filter buttons, most useful for an AV/electrical takeoff first. */
const FILTERS: { tag: SheetTag; label: string }[] = [
  { tag: 'floor-plan', label: 'Floor plans' },
  { tag: 'rcp', label: 'RCP' },
  { tag: 'lighting', label: 'Lighting' },
  { tag: 'power', label: 'Power' },
  { tag: 'low-voltage', label: 'Low voltage' },
  { tag: 'electrical', label: 'Electrical' },
  { tag: 'fire-alarm', label: 'Fire alarm' },
  { tag: 'demolition', label: 'Demo' },
  { tag: 'site', label: 'Site' },
  { tag: 'roof', label: 'Roof' },
  { tag: 'elevation', label: 'Elevations' },
  { tag: 'section', label: 'Sections' },
  { tag: 'detail', label: 'Details' },
  { tag: 'schedule', label: 'Schedules' },
  { tag: 'mechanical', label: 'Mechanical' },
  { tag: 'plumbing', label: 'Plumbing' },
  { tag: 'structural', label: 'Structural' },
  { tag: 'finish', label: 'Finish' },
  { tag: 'general', label: 'General' },
  { tag: 'no-text', label: 'Scanned' },
];

/** Shown as buttons; everything else goes in the "More…" menu. */
const PRIMARY = new Set<SheetTag>([
  'floor-plan',
  'rcp',
  'lighting',
  'power',
  'low-voltage',
  'electrical',
]);

export function SheetNavigator() {
  const allSheets = useProjectStore((s) => s.project?.sheets ?? NO_SHEETS);
  const sheets = allSheets.filter((s) => !isSchematic(s));
  const schematics = allSheets.filter(isSchematic);
  const activeId = useUiStore((s) => s.activeSheetId);
  const setActive = useUiStore((s) => s.setActiveSheet);
  const filter = useUiStore((s) => s.sheetFilter);
  const setFilter = useUiStore((s) => s.setSheetFilter);
  const { done, total } = useRecognition();
  const setCollapsed = useUiStore((s) => s.setSheetsCollapsed);

  const counts = new Map<SheetTag, number>();
  for (const s of sheets) for (const t of s.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  const available = FILTERS.filter((f) => counts.has(f.tag));
  const active = filter !== 'all' && counts.has(filter) ? filter : 'all';
  const shown = active === 'all' ? sheets : sheets.filter((s) => s.tags.includes(active));

  return (
    <nav className="sheet-nav" aria-label="Sheets">
      <div className="sheet-nav-header">
        <div className="panel-title">
          Sheets ({active === 'all' ? sheets.length : `${shown.length} of ${sheets.length}`})
        </div>
        <button
          className="rail-toggle"
          onClick={() => setCollapsed(true)}
          title="Hide the sheet list (more room for the drawing)"
          aria-label="Hide the sheet list"
          aria-expanded="true"
        >
          <Chevron dir="left" />
        </button>
      </div>
      {total > 0 && done < total && (
        <div className="sheet-progress" aria-live="polite">
          Reading sheet titles… {done}/{total}
        </div>
      )}
      {available.length > 0 && (
        <div className="sheet-filters" role="group" aria-label="Filter sheets by type">
          <button
            className={active === 'all' ? 'chip active' : 'chip'}
            onClick={() => setFilter('all')}
          >
            All
          </button>
          {available
            .filter((f) => PRIMARY.has(f.tag))
            .map((f) => (
              <button
                key={f.tag}
                className={active === f.tag ? 'chip active' : 'chip'}
                aria-pressed={active === f.tag}
                onClick={() => setFilter(active === f.tag ? 'all' : f.tag)}
              >
                {f.label} <span className="chip-count">{counts.get(f.tag)}</span>
              </button>
            ))}
          {available.some((f) => !PRIMARY.has(f.tag)) && (
            <select
              className={`chip chip-select ${active !== 'all' && !PRIMARY.has(active) ? 'active' : ''}`}
              aria-label="More sheet types"
              value={active !== 'all' && !PRIMARY.has(active) ? active : ''}
              onChange={(e) => setFilter((e.target.value || 'all') as SheetTag | 'all')}
            >
              <option value="">More…</option>
              {available
                .filter((f) => !PRIMARY.has(f.tag))
                .map((f) => (
                  <option key={f.tag} value={f.tag}>
                    {f.label} ({counts.get(f.tag)})
                  </option>
                ))}
            </select>
          )}
        </div>
      )}
      <ol>
        {shown.map((sheet) => (
          <li key={sheet.id}>
            <button
              ref={sheet.id === activeId ? scrollIntoViewIfNeeded : undefined}
              className={`sheet-item ${sheet.id === activeId ? 'active' : ''}`}
              onClick={() => setActive(sheet.id)}
              aria-current={sheet.id === activeId}
            >
              <Thumbnail sheet={sheet} />
              <SheetLabel sheet={sheet} />
              {sheet.scale && <span className="sheet-scale">{sheet.scale.label}</span>}
            </button>
          </li>
        ))}
      </ol>
      <SchematicList schematics={schematics} />
    </nav>
  );
}

/** Schematic pages, after the plan sheets: add, open, rename (double-click), delete. */
function SchematicList({ schematics }: { schematics: Sheet[] }) {
  const activeId = useUiStore((s) => s.activeSheetId);
  const setActive = useUiStore((s) => s.setActiveSheet);
  const addSheet = useProjectStore((s) => s.addSchematicSheet);
  const removeSheet = useProjectStore((s) => s.removeSchematicSheet);

  const [justAdded, setJustAdded] = useState<string | null>(null);
  const add = () => {
    const sheet = addSheet();
    if (!sheet) return;
    setJustAdded(sheet.id);
    // Only its first showing opens for naming (not again if the list is folded and reopened).
    setTimeout(() => setJustAdded(null), 500);
    const ui = useUiStore.getState();
    ui.setActiveSheet(sheet.id);
    // Straight to the toolbox and device list, with nothing picked yet (a click on the new
    // page shouldn't drop whatever gear was picked last).
    ui.setTool('symbol');
    useUiStore.setState({ activeSymbolId: null, placingDeviceId: null });
  };

  const remove = (sheet: Sheet) => {
    // Lines with both ends on this page go with it; count the ones that reached other pages.
    const p = useProjectStore.getState().project;
    const pageLines = p
      ? p.connections.filter((c) =>
          [c.fromBlockId, c.toBlockId].every(
            (id) => p.schematicBlocks.find((b) => b.id === id)?.sheetId === sheet.id,
          ),
        ).length
      : 0;
    // Leave the page first, for the one before it (or the first plan sheet).
    if (activeId === sheet.id) {
      const all = useProjectStore.getState().project?.sheets ?? [];
      const i = all.findIndex((s) => s.id === sheet.id);
      setActive((all[i - 1] ?? all[i + 1])?.id ?? null);
    }
    const before = useProjectStore.getState().project?.connections.length ?? 0;
    removeSheet(sheet.id);
    const lost = before - (useProjectStore.getState().project?.connections.length ?? 0);
    const crossing = lost - pageLines;
    useUiStore
      .getState()
      .showNotice(
        `Deleted ${sheet.name}` +
          (crossing > 0 ? `, and ${crossing} line${crossing === 1 ? '' : 's'} to other pages` : ''),
        true,
      );
  };

  return (
    <div className="schematic-section">
      <div className="sheet-nav-header">
        <div className="panel-title">Schematics ({schematics.length})</div>
      </div>
      {schematics.length > 0 && (
        <ol>
          {schematics.map((sheet) => (
            <li key={sheet.id} className="schematic-item">
              <button
                ref={sheet.id === activeId ? scrollIntoViewIfNeeded : undefined}
                className={`sheet-item ${sheet.id === activeId ? 'active' : ''}`}
                onClick={() => setActive(sheet.id)}
                aria-current={sheet.id === activeId}
              >
                <SchematicThumb sheet={sheet} />
                <SheetLabel sheet={sheet} nameNow={sheet.id === justAdded} />
              </button>
              <button
                className="icon-button schematic-delete"
                onClick={() => remove(sheet)}
                title={`Delete ${sheet.name} (Undo brings it back)`}
                aria-label={`Delete ${sheet.name}`}
              >
                <CloseIcon />
              </button>
            </li>
          ))}
        </ol>
      )}
      <button className="new-schematic" onClick={add}>
        <PlusIcon size={14} />
        New schematic page
      </button>
    </div>
  );
}

/** A schematic page in miniature: its border, title box and device boxes. */
function SchematicThumb({ sheet }: { sheet: Sheet }) {
  const blocks = useProjectStore((s) => s.project?.schematicBlocks);
  const mine = (blocks ?? []).filter((b) => b.sheetId === sheet.id);
  const i = 18;
  return (
    <div className="thumb" style={{ aspectRatio: String(sheet.width / sheet.height) }}>
      <svg
        viewBox={`0 0 ${sheet.width} ${sheet.height}`}
        className="schematic-thumb"
        aria-hidden="true"
      >
        <rect width={sheet.width} height={sheet.height} fill="#ffffff" />
        <rect
          x={i}
          y={i}
          width={sheet.width - 2 * i}
          height={sheet.height - 2 * i}
          fill="none"
          stroke="#212529"
          strokeWidth={4}
        />
        <rect
          x={sheet.width - i - 216}
          y={sheet.height - i - 40}
          width={216}
          height={40}
          fill="none"
          stroke="#212529"
          strokeWidth={4}
        />
        {mine.map((b) => {
          const r = blockRect(b, schematicScale(sheet));
          return (
            <rect
              key={b.id}
              x={r.x}
              y={r.y}
              width={r.w}
              height={r.h}
              rx={4}
              fill="#ffffff"
              stroke="#212529"
              strokeWidth={5}
            />
          );
        })}
      </svg>
    </div>
  );
}

/** Number and title; double-click the name to rename the sheet. */
function SheetLabel({ sheet, nameNow = false }: { sheet: Sheet; nameNow?: boolean }) {
  const rename = useProjectStore((s) => s.renameSheet);
  // A page just made opens with its name ready to type over.
  const [editing, setEditing] = useState<string | null>(nameNow ? sheet.name : null);
  if (editing !== null) {
    const commit = () => {
      rename(sheet.id, editing);
      setEditing(null);
    };
    return (
      <input
        className="sheet-name-input"
        aria-label="Sheet name"
        autoFocus
        onFocus={(e) => e.target.select()}
        placeholder="e.g. Video, Audio, Network"
        value={editing}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => setEditing(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') setEditing(null);
        }}
      />
    );
  }
  return (
    <span
      className="sheet-label"
      title="Double-click to rename"
      onDoubleClick={(e) => {
        e.stopPropagation();
        setEditing(sheet.name);
      }}
    >
      <span className="sheet-name">{sheet.name}</span>
      {sheet.title && <span className="sheet-title">{sheet.title}</span>}
      {!sheet.title && sheet.tags.includes('no-text') && (
        <span className="sheet-title">Scanned sheet</span>
      )}
    </span>
  );
}

/** Keep the active sheet visible when you page through sheets with the keyboard. */
function scrollIntoViewIfNeeded(el: HTMLElement | null) {
  el?.scrollIntoView({ block: 'nearest' });
}

/** Renders lazily: only once scrolled into view, one at a time, after the main sheet. */
function Thumbnail({ sheet }: { sheet: Sheet }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      rootMargin: '200px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || url) return;
    let wanted = true;
    let cancel: (() => void) | null = null;
    enqueueBackground(
      async () => {
        const page = await getPage(sheet.documentId, sheet.pageIndex);
        const handle = renderThumbnail(page, THUMB_PX);
        cancel = handle.cancel;
        const canvas = await handle.promise;
        // Keep a small image rather than a live canvas to save memory.
        const dataUrl = canvas.toDataURL('image/png');
        releaseCanvas(canvas);
        return dataUrl;
      },
      () => wanted,
    )
      .then((u) => wanted && u && setUrl(u))
      .catch((e) => {
        if (!isRenderCancelled(e)) console.error('Thumbnail failed', e);
      });
    return () => {
      wanted = false;
      cancel?.();
    };
  }, [visible, url, sheet.documentId, sheet.pageIndex]);

  const aspect = sheet.width / sheet.height;
  return (
    <div ref={ref} className="thumb" style={{ aspectRatio: String(aspect) }}>
      {url && <img src={url} alt="" draggable={false} />}
    </div>
  );
}

export function Chevron({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={dir === 'left' ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} />
    </svg>
  );
}
