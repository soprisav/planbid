import { useState } from 'react';
import { GRID_SIZES } from '../core/grid';
import type { Trade } from '../model/types';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { LIBRARIES } from '../symbols/library';
import { SymbolIcon } from './SymbolIcon';

const NO_DEVICES: never[] = [];

/** Pick a symbol to place, and set the room/system new devices go into. */
export function SymbolPalette() {
  const [trade, setTrade] = useState<Trade>(LIBRARIES[0]?.trade ?? 'av');
  const tool = useUiStore((s) => s.tool);
  const activeSymbolId = useUiStore((s) => s.activeSymbolId);
  const pickSymbol = useUiStore((s) => s.pickSymbol);
  const stickyRoom = useUiStore((s) => s.stickyRoom);
  const stickySystem = useUiStore((s) => s.stickySystem);
  const setSticky = useUiStore((s) => s.setSticky);
  const devices = useProjectStore((s) => s.project?.devices ?? NO_DEVICES);

  const library = LIBRARIES.find((l) => l.trade === trade) ?? LIBRARIES[0];
  // Only while placing symbols; other tools get the room for their own panels.
  if (!library || tool !== 'symbol') return null;
  const categories = [...new Set(library.symbols.map((s) => s.category))];
  const rooms = [...new Set(devices.map((d) => d.room).filter(Boolean))] as string[];
  const systems = [...new Set(devices.map((d) => d.system).filter(Boolean))] as string[];

  return (
    <section className="panel">
      <div className="panel-title">Symbols</div>
      <div className="segmented" role="tablist" aria-label="Trade">
        {LIBRARIES.map((l) => (
          <button
            key={l.id}
            role="tab"
            aria-selected={l.trade === trade}
            className={l.trade === trade ? 'active' : ''}
            onClick={() => setTrade(l.trade)}
          >
            {l.name}
          </button>
        ))}
      </div>
      <GridControls />
      {categories.map((cat) => (
        <div key={cat} className="symbol-group">
          <div className="symbol-group-title">{cat}</div>
          <div className="symbol-grid">
            {library.symbols
              .filter((s) => s.category === cat)
              .map((s) => {
                const active = tool === 'symbol' && activeSymbolId === s.id;
                return (
                  <button
                    key={s.id}
                    className={`symbol-button ${active ? 'active' : ''}`}
                    title={`${s.name} (${s.tagPrefix})`}
                    aria-label={s.name}
                    aria-pressed={active}
                    onClick={() => pickSymbol(s.id)}
                  >
                    <SymbolIcon symbol={s} />
                    <span className="symbol-label">{s.shortName}</span>
                  </button>
                );
              })}
          </div>
        </div>
      ))}
      <div className="sticky-fields">
        <div className="panel-note">New devices go into:</div>
        <label>
          Room
          <input
            list="room-options"
            placeholder="e.g. Living Room"
            value={stickyRoom}
            onChange={(e) => setSticky({ room: e.target.value })}
          />
        </label>
        <label>
          System
          <input
            list="system-options"
            placeholder="Symbol default"
            value={stickySystem}
            onChange={(e) => setSticky({ system: e.target.value })}
          />
        </label>
        <datalist id="room-options">
          {rooms.map((r) => (
            <option key={r} value={r} />
          ))}
        </datalist>
        <datalist id="system-options">
          {systems.map((r) => (
            <option key={r} value={r} />
          ))}
        </datalist>
      </div>
    </section>
  );
}

/** Snap-to-grid for symbols: on/off (G), grid size, show the lines. */
function GridControls() {
  const grid = useUiStore((s) => s.grid);
  const setGrid = useUiStore((s) => s.setGrid);
  const sheetId = useUiStore((s) => s.activeSheetId);
  const hasScale = useProjectStore(
    (s) => !!s.project?.sheets.find((sh) => sh.id === sheetId)?.scale,
  );

  return (
    <div className="grid-controls">
      <div className="grid-row">
        <label
          className="checkbox"
          title="Snap symbols to a grid (G). Hold Alt/Option to place one off the grid."
        >
          <input
            type="checkbox"
            checked={grid.snap}
            onChange={(e) => setGrid({ snap: e.target.checked })}
          />
          Snap to grid
        </label>
        <select
          aria-label="Grid size"
          value={grid.inches}
          onChange={(e) => setGrid({ inches: Number(e.target.value) })}
        >
          {GRID_SIZES.map((g) => (
            <option key={g.inches} value={g.inches}>
              {g.label}
            </option>
          ))}
        </select>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={grid.show}
            disabled={!grid.snap}
            onChange={(e) => setGrid({ show: e.target.checked })}
          />
          Show grid
        </label>
      </div>
      {grid.snap && !hasScale && (
        <div className="panel-note warn">Set this sheet’s scale to use the grid.</div>
      )}
    </div>
  );
}
