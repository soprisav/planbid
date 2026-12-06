/**
 * The side panel on a schematic page while adding things (the Devices tool):
 * head-end gear from the toolbox, and the devices already on your plans.
 * Click one, then click the page; or drag it onto the page.
 */

import { PageLayout } from './PageLayout';
import { useMemo, useState } from 'react';
import { sharedName, targetReady, type FrameTarget } from '../model/frames';
import { FrameChooser } from './FrameChooser';
import { isSchematic } from '../model/schematic';
import type { Device, Id } from '../model/types';
import { useProjectStore } from '../store/projectStore';
import { useActiveSheet } from '../store/selectors';
import { useUiStore } from '../store/uiStore';
import { getSymbol, SCHEMATIC_LIBRARIES } from '../symbols/library';
import { DRAG_DEVICE, DRAG_SYMBOL } from '../tools/schematicTool';
import { StickyFields } from './SymbolPalette';
import { SymbolIcon } from './SymbolIcon';

type GroupBy = 'room' | 'rack' | 'system';

export function SchematicPalette() {
  const sheet = useActiveSheet();
  const tool = useUiStore((s) => s.tool);
  if (!sheet || !isSchematic(sheet) || tool !== 'symbol') return null;
  return (
    <>
      <GearToolbox />
      <PlanDeviceList sheetId={sheet.id} />
      <section className="panel">
        <div className="panel-title">Layout</div>
        <PageLayout />
      </section>
    </>
  );
}

/** Head-end gear: each click on the page adds new gear with the next tag. */
function GearToolbox() {
  const activeSymbolId = useUiStore((s) => s.activeSymbolId);
  const placing = useUiStore((s) => s.placingDeviceId !== null);
  const pickSymbol = useUiStore((s) => s.pickSymbol);
  return (
    <section className="panel">
      <div className="panel-title">Head-end gear</div>
      {SCHEMATIC_LIBRARIES.map((lib) =>
        [...new Set(lib.symbols.map((s) => s.category))].map((cat) => (
          <div key={`${lib.id}-${cat}`} className="symbol-group">
            <div className="symbol-group-title">{cat}</div>
            <div className="symbol-grid">
              {lib.symbols
                .filter((s) => s.category === cat)
                .map((s) => {
                  const active = !placing && activeSymbolId === s.id;
                  return (
                    <button
                      key={s.id}
                      className={`symbol-button ${active ? 'active' : ''}`}
                      title={`${s.name} (${s.tagPrefix}): click it, then click the page, or drag it there`}
                      aria-label={s.name}
                      aria-pressed={active}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData(DRAG_SYMBOL, s.id);
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      onClick={() => pickSymbol(s.id)}
                    >
                      <SymbolIcon symbol={s} />
                      <span className="symbol-label">{s.shortName}</span>
                    </button>
                  );
                })}
            </div>
          </div>
        )),
      )}
      <StickyFields what="New gear" roomPlaceholder="e.g. AV closet" />
    </section>
  );
}

/**
 * Every device in the project, grouped by room or system, with where each is
 * already shown. Picking one adds one box for it (the same device, not a copy).
 */
function PlanDeviceList({ sheetId }: { sheetId: Id }) {
  const devices = useProjectStore((s) => s.project?.devices);
  const blocks = useProjectStore((s) => s.project?.schematicBlocks);
  const placingId = useUiStore((s) => s.placingDeviceId);
  const pick = useUiStore((s) => s.pickPlacingDevice);
  const [query, setQuery] = useState('');
  const [groupBy, setGroupBy] = useState<GroupBy>('room');
  const [hidePlaced, setHidePlaced] = useState(false);
  // Ticked devices, to put on the page together (in a frame).
  const [ticked, setTicked] = useState<ReadonlySet<Id>>(new Set());
  const [target, setTarget] = useState<FrameTarget>({ mode: 'none' });
  const setPlacingBatch = useUiStore((s) => s.setPlacingBatch);
  const batchWaiting = useUiStore((s) => s.placingBatch !== null);
  const tick = (ids: Id[], on: boolean) =>
    setTicked((t) => {
      const next = new Set(t);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  const tickedDevices = (devices ?? []).filter((d) => ticked.has(d.id));

  const groups = useMemo(() => {
    const shownOn = new Map<Id, Set<Id>>();
    for (const b of blocks ?? []) {
      shownOn.set(b.deviceId, (shownOn.get(b.deviceId) ?? new Set()).add(b.sheetId));
    }
    const q = query.trim().toLowerCase();
    const rows = (devices ?? [])
      .map((d) => ({ d, pages: shownOn.get(d.id) ?? new Set<Id>() }))
      .filter(({ pages }) => !hidePlaced || pages.size === 0)
      .filter(({ d }) => !q || searchText(d).includes(q));
    const byKey = new Map<string, typeof rows>();
    for (const r of rows) {
      const key =
        (groupBy === 'room' ? r.d.room : groupBy === 'rack' ? r.d.rack : r.d.system) ?? '';
      byKey.set(key, [...(byKey.get(key) ?? []), r]);
    }
    // Named groups A–Z, then the unnamed one; devices by tag inside each.
    return [...byKey.entries()]
      .sort(([a], [b]) => (!a ? 1 : !b ? -1 : a.localeCompare(b, undefined, { numeric: true })))
      .map(([key, list]) => ({
        key,
        rows: list.sort((x, y) => x.d.tag.localeCompare(y.d.tag, undefined, { numeric: true })),
      }));
  }, [devices, blocks, query, groupBy, hidePlaced]);

  const total = devices?.length ?? 0;
  const noName = groupBy === 'room' ? 'No room' : groupBy === 'rack' ? 'No rack' : 'No system';

  return (
    <section className="panel">
      <div className="panel-title">Devices</div>
      {total === 0 ? (
        <p className="panel-note">
          No devices yet. Place symbols on your plans, or add head-end gear above.
        </p>
      ) : (
        <>
          <p className="panel-note">
            Click one, then click the page (or drag it there). Or tick several (or a whole room) to
            add them together, in a room or rack frame. It's the same device as on the plan, so
            edits show in both places.
          </p>
          <input
            className="schem-search"
            type="search"
            placeholder="Find a tag, name or room"
            aria-label="Find a device"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="schem-list-options">
            <select
              aria-label="Group devices by"
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as GroupBy)}
            >
              <option value="room">By room</option>
              <option value="rack">By rack</option>
              <option value="system">By system</option>
            </select>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={hidePlaced}
                onChange={(e) => setHidePlaced(e.target.checked)}
              />
              Not on a schematic yet
            </label>
          </div>
          {groups.length === 0 && <p className="panel-note">No devices match.</p>}
          {groups.map((g) => (
            <div key={g.key || '-'} className="schem-group">
              <label className="symbol-group-title schem-group-tick">
                <input
                  type="checkbox"
                  aria-label={`Tick every device in ${g.key || noName}`}
                  checked={g.rows.every(({ d }) => ticked.has(d.id))}
                  onChange={(e) =>
                    tick(
                      g.rows.map(({ d }) => d.id),
                      e.target.checked,
                    )
                  }
                />
                {g.key || noName} <span className="chip-count">{g.rows.length}</span>
              </label>
              <ul className="measure-list schem-list">
                {g.rows.map(({ d, pages }) => (
                  <DeviceRow
                    key={d.id}
                    d={d}
                    pages={pages}
                    sheetId={sheetId}
                    active={placingId === d.id}
                    onPick={() => pick(placingId === d.id ? null : d.id)}
                    ticked={ticked.has(d.id)}
                    onTick={(on) => tick([d.id], on)}
                  />
                ))}
              </ul>
            </div>
          ))}
          {ticked.size > 0 && (
            <div className="batch-bar">
              <div className="batch-count">
                {ticked.size} ticked
                <button className="link-button" onClick={() => setTicked(new Set())}>
                  Clear
                </button>
              </div>
              <FrameChooser
                sheetId={sheetId}
                value={target}
                onChange={setTarget}
                allowNone
                suggest={(kind) => sharedName(tickedDevices, kind)}
              />
              <button
                className="primary"
                disabled={!targetReady(target)}
                onClick={() => {
                  setPlacingBatch({ deviceIds: tickedDevices.map((d) => d.id), target });
                  setTicked(new Set());
                }}
              >
                Place {ticked.size} on the page
              </button>
            </div>
          )}
          {batchWaiting && (
            <p className="panel-note batch-waiting">
              Click the page where the first box goes (Esc to cancel).
            </p>
          )}
        </>
      )}
    </section>
  );
}

function DeviceRow({
  d,
  pages,
  sheetId,
  active,
  onPick,
  ticked,
  onTick,
}: {
  ticked: boolean;
  onTick: (on: boolean) => void;
  d: Device;
  /** Schematic pages it's already shown on. */
  pages: Set<Id>;
  sheetId: Id;
  active: boolean;
  onPick: () => void;
}) {
  const sym = getSymbol(d.symbolId);
  const here = pages.has(sheetId);
  const badge = here
    ? pages.size > 1
      ? `Here + ${pages.size - 1}`
      : 'On this page'
    : pages.size
      ? `On ${pages.size} page${pages.size > 1 ? 's' : ''}`
      : null;
  return (
    <li className={`schem-row-wrap ${active ? 'selected' : ''}`}>
      <input
        type="checkbox"
        className="schem-tick"
        aria-label={`Tick ${d.tag || 'device'}`}
        checked={ticked}
        onChange={(e) => onTick(e.target.checked)}
      />
      <button
        className="measure-row schem-row"
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_DEVICE, d.id);
          e.dataTransfer.effectAllowed = 'copy';
        }}
        onClick={onPick}
        aria-pressed={active}
        title={
          here
            ? `${d.tag} is already on this page. Adding it again shows it twice (flagged on the drawing).`
            : `Add ${d.tag} to this page`
        }
      >
        {sym && <SymbolIcon symbol={sym} size={24} attrs={d.attrs} />}
        <span className="schem-row-text">
          <span className="schem-row-tag">{d.tag || 'Device'}</span>
          <span className="measure-detail">
            {[d.manufacturer, d.model].filter(Boolean).join(' ') || sym?.name || d.symbolId}
          </span>
        </span>
        {badge && <span className={`schem-badge ${here ? 'here' : ''}`}>{badge}</span>}
      </button>
    </li>
  );
}

function searchText(d: Device): string {
  const sym = getSymbol(d.symbolId);
  return [d.tag, sym?.name, d.room, d.system, d.manufacturer, d.model]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}
