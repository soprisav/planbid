import { sharedAttrs } from '../model/report';
import { devicesShownOn, isSchematic } from '../model/schematic';
import type { DeviceAttrs } from '../model/types';
import { useProjectStore } from '../store/projectStore';
import { useActiveSheet } from '../store/selectors';
import { useUiStore } from '../store/uiStore';
import { getSymbol } from '../symbols/library';
import { SymbolIcon } from './SymbolIcon';

/** Device counts by type: this sheet and the whole project (quantity-weighted). */
export function DeviceCounts() {
  const sheet = useActiveSheet();
  const devices = useProjectStore((s) => s.project?.devices);
  const blocks = useProjectStore((s) => s.project?.schematicBlocks);
  const pickSymbol = useUiStore((s) => s.pickSymbol);
  if (!sheet || !devices || devices.length === 0) return null;

  // "This sheet": devices drawn on it, as symbols or (schematic pages) as boxes.
  const here = new Set(
    devicesShownOn({ devices, schematicBlocks: blocks ?? [] }, [sheet.id]).map((d) => d.id),
  );
  const rows = new Map<string, { sheet: number; project: number; attrs: DeviceAttrs[] }>();
  for (const d of devices) {
    const r = rows.get(d.symbolId) ?? { sheet: 0, project: 0, attrs: [] };
    r.project += d.quantity;
    if (here.has(d.id)) r.sheet += d.quantity;
    r.attrs.push(d.attrs);
    rows.set(d.symbolId, r);
  }
  // A schematic page lists only what's on it (plan totals live on the plan sheets).
  const schematic = isSchematic(sheet);
  const sorted = [...rows.entries()]
    .filter(([, r]) => !schematic || r.sheet > 0)
    .sort(
      (a, b) =>
        (getSymbol(a[0])?.trade ?? '').localeCompare(getSymbol(b[0])?.trade ?? '') ||
        (getSymbol(a[0])?.name ?? a[0]).localeCompare(getSymbol(b[0])?.name ?? b[0]),
    );

  return (
    <section className="panel">
      <div className="panel-title">Device counts</div>
      <table className="counts-table">
        <thead>
          <tr>
            <th scope="col">Device</th>
            <th scope="col" title={schematic ? 'On this page' : 'On this sheet'}>
              {schematic ? 'Page' : 'Sheet'}
            </th>
            <th scope="col" title="In the whole project">
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {sorted.map(([id, r]) => {
            const sym = getSymbol(id);
            return (
              <tr key={id}>
                <td>
                  {schematic ? (
                    <span className="count-name">
                      {sym && <SymbolIcon symbol={sym} size={18} attrs={sharedAttrs(r.attrs)} />}
                      {sym?.name ?? id}
                    </span>
                  ) : (
                    <button
                      className="count-name"
                      onClick={() => sym && pickSymbol(sym.id)}
                      title="Place more of these"
                    >
                      {sym && <SymbolIcon symbol={sym} size={18} attrs={sharedAttrs(r.attrs)} />}
                      {sym?.name ?? id}
                    </button>
                  )}
                </td>
                <td className={r.sheet ? '' : 'zero'}>{r.sheet}</td>
                <td>{r.project}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {schematic && sorted.length === 0 && <p className="panel-note">Nothing on this page yet.</p>}
    </section>
  );
}
