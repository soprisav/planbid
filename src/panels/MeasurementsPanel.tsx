import { measurementValue } from '../model/measure';
import { useProjectStore } from '../store/projectStore';
import { useActiveSheet } from '../store/selectors';
import { useUiStore } from '../store/uiStore';

export function MeasurementsPanel() {
  const sheet = useActiveSheet();
  const all = useProjectStore((s) => s.project?.measurements);
  const denominator = useProjectStore((s) => s.project?.settings.lengthDenominator ?? 8);
  const remove = useProjectStore((s) => s.removeMeasurement);
  const selectedId = useUiStore((s) => s.selectedId);
  const select = useUiStore((s) => s.select);
  if (!sheet) return null;

  const list = (all ?? []).filter((m) => m.sheetId === sheet.id);

  return (
    <section className="panel">
      <div className="panel-title">Measurements ({list.length})</div>
      {list.length === 0 ? (
        <p className="panel-note">Pick Measure (L) and click two points.</p>
      ) : (
        <ul className="measure-list">
          {list.map((m, i) => (
            <li key={m.id} className={m.id === selectedId ? 'selected' : ''}>
              <button className="measure-row" onClick={() => select(m.id)}>
                <span className="measure-index">{i + 1}</span>
                <span className="measure-value">
                  {measurementValue(m, sheet.scale, denominator).text}
                </span>
              </button>
              <button
                className="icon-button"
                onClick={() => remove(m.id)}
                aria-label="Delete measurement"
                title="Delete (Del)"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
