import { useState } from 'react';
import { GRID_SIZES, SCHEMATIC_GRID_SIZES } from '../core/grid';
import { isSchematic } from '../model/schematic';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { PLAN_LIBRARIES } from '../symbols/library';
import { SymbolIcon } from './SymbolIcon';

const NO_DEVICES: never[] = [];

/** Pick a symbol to place, and set the room/system new devices go into. */
export function SymbolPalette() {
  const [libraryId, setLibraryId] = useState(PLAN_LIBRARIES[0]?.id ?? '');
  const tool = useUiStore((s) => s.tool);
  const activeSymbolId = useUiStore((s) => s.activeSymbolId);
  const pickSymbol = useUiStore((s) => s.pickSymbol);
  const activeSheetId = useUiStore((s) => s.activeSheetId);

  const onSchematic = useProjectStore((s) =>
    isSchematic(s.project?.sheets.find((sh) => sh.id === activeSheetId)),
  );
  const library = PLAN_LIBRARIES.find((l) => l.id === libraryId) ?? PLAN_LIBRARIES[0];
  // Only while placing symbols; other tools get the room for their own panels.
  // Schematic pages have their own panel (SchematicPalette).
  if (!library || tool !== 'symbol' || onSchematic) return null;
  const categories = [...new Set(library.symbols.map((s) => s.category))];

  return (
    <section className="panel">
      <div className="panel-title">Symbols</div>
      <div className="segmented" role="tablist" aria-label="Trade">
        {PLAN_LIBRARIES.map((l) => (
          <button
            key={l.id}
            role="tab"
            aria-selected={l.id === library.id}
            className={l.id === library.id ? 'active' : ''}
            onClick={() => setLibraryId(l.id)}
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
      <StickyFields what="New devices" roomPlaceholder="e.g. Living Room" />
    </section>
  );
}

/** Room and system that newly placed devices get (remembered while you place). */
export function StickyFields({ what, roomPlaceholder }: { what: string; roomPlaceholder: string }) {
  const stickyRoom = useUiStore((s) => s.stickyRoom);
  const stickySystem = useUiStore((s) => s.stickySystem);
  const setSticky = useUiStore((s) => s.setSticky);
  const devices = useProjectStore((s) => s.project?.devices ?? NO_DEVICES);
  const rooms = [...new Set(devices.map((d) => d.room).filter(Boolean))] as string[];
  const systems = [...new Set(devices.map((d) => d.system).filter(Boolean))] as string[];
  return (
    <div className="sticky-fields">
      <div className="panel-note">{what} go into:</div>
      <label>
        Room
        <input
          list="room-options"
          placeholder={roomPlaceholder}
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
  );
}

/**
 * Snap-to-grid: on/off (G), grid size, show the lines. On plans the size is
 * real (1 ft); on schematic pages it's on paper (1/8"), since they have no scale.
 */
export function GridControls() {
  const grid = useUiStore((s) => s.grid);
  const setGrid = useUiStore((s) => s.setGrid);
  const sheetId = useUiStore((s) => s.activeSheetId);
  const sheet = useProjectStore((s) => s.project?.sheets.find((sh) => sh.id === sheetId));
  const schematic = isSchematic(sheet);
  const hasScale = schematic || !!sheet?.scale;
  const sizes = schematic ? SCHEMATIC_GRID_SIZES : GRID_SIZES;
  const size = schematic ? grid.paperInches : grid.inches;

  return (
    <div className="grid-controls">
      <div className="grid-row">
        <label
          className="checkbox"
          title={`Snap ${schematic ? 'boxes' : 'symbols'} to a grid (G). Hold Alt/Option to place one off the grid.`}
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
          value={size}
          onChange={(e) =>
            setGrid(
              schematic
                ? { paperInches: Number(e.target.value) }
                : { inches: Number(e.target.value) },
            )
          }
        >
          {sizes.map((g) => (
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
