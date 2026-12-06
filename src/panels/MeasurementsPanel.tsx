import { formatFeetInches, formatSquareFeet } from '../core/units';
import { measurementValue } from '../model/measure';
import { useProjectStore } from '../store/projectStore';
import { useActiveSheet } from '../store/selectors';
import { useUiStore } from '../store/uiStore';
import { CloseIcon } from './Icons';

const KIND_LABEL = { length: 'Length', polyline: 'Run', area: 'Area' } as const;

export function MeasurementsPanel() {
  const sheet = useActiveSheet();
  const all = useProjectStore((s) => s.project?.measurements);
  const denominator = useProjectStore((s) => s.project?.settings.lengthDenominator ?? 8);
  const remove = useProjectStore((s) => s.removeMeasurement);
  const selectedId = useUiStore((s) => s.selectedId);
  const select = useUiStore((s) => s.select);
  const measuring = useUiStore(
    (s) => s.tool === 'length' || s.tool === 'polyline' || s.tool === 'area',
  );
  if (!sheet) return null;

  const rows = (all ?? [])
    .filter((m) => m.sheetId === sheet.id)
    .map((m) => ({ m, v: measurementValue(m, sheet.scale, denominator) }));

  // Totals only make sense once the sheet has a scale.
  let lengthTotal = 0;
  let areaTotal = 0;
  let lengthCount = 0;
  let areaCount = 0;
  for (const { m, v } of rows) {
    if (v.real === null) continue;
    if (m.kind === 'area') {
      areaTotal += v.real;
      areaCount++;
    } else {
      lengthTotal += v.real;
      lengthCount++;
    }
  }

  return (
    <section className="panel">
      <div className="panel-title">Measurements ({rows.length})</div>
      {rows.length === 0 ? (
        <p className="panel-note">
          {measuring
            ? 'No measurements on this sheet yet.'
            : 'No measurements on this sheet yet. Pick Measure (L) and click on the sheet.'}
        </p>
      ) : (
        <>
          <ul className="measure-list">
            {rows.map(({ m, v }, i) => (
              <li key={m.id} className={m.id === selectedId ? 'selected' : ''}>
                <button className="measure-row" onClick={() => select(m.id)}>
                  <span className="measure-index">{i + 1}</span>
                  <span className="measure-kind">{KIND_LABEL[m.kind]}</span>
                  <span className="measure-value">
                    {v.text}
                    {v.detail && <span className="measure-detail">{v.detail}</span>}
                  </span>
                </button>
                <button
                  className="icon-button"
                  onClick={() => remove(m.id)}
                  aria-label="Delete measurement"
                  title="Delete (Del)"
                >
                  <CloseIcon />
                </button>
              </li>
            ))}
          </ul>
          {(lengthCount > 1 || areaCount > 1) && (
            <div className="measure-totals">
              {lengthCount > 1 && (
                <div>
                  Total length <strong>{formatFeetInches(lengthTotal, denominator)}</strong>
                </div>
              )}
              {areaCount > 1 && (
                <div>
                  Total area <strong>{formatSquareFeet(areaTotal)}</strong>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** The Measure tool's options: length, polyline or area. */
export function MeasureOptions() {
  const tool = useUiStore((s) => s.tool);
  const setTool = useUiStore((s) => s.setTool);
  if (tool !== 'length' && tool !== 'polyline' && tool !== 'area') return null;
  return (
    <section className="panel">
      <div className="panel-title">Measure</div>
      <div className="segmented" role="radiogroup" aria-label="Measure">
        {(
          [
            ['length', 'Length', 'L'],
            ['polyline', 'Polyline', 'P'],
            ['area', 'Area', 'A'],
          ] as const
        ).map(([id, label, key]) => (
          <button
            key={id}
            role="radio"
            aria-checked={tool === id}
            className={tool === id ? 'active' : ''}
            onClick={() => setTool(id)}
            title={`${label} (${key})`}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="panel-note">Click on the sheet to start. Lengths and areas are listed below.</p>
    </section>
  );
}
