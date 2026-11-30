import { PRESET_SCALES, findPreset, presetToRealInchesPerPoint } from '../core/scale';
import { useProjectStore } from '../store/projectStore';
import { useActiveSheet } from '../store/selectors';
import { useUiStore } from '../store/uiStore';

export function ScalePanel() {
  const sheet = useActiveSheet();
  const sheetCount = useProjectStore((s) => s.project?.sheets.length ?? 0);
  const setSheetScale = useProjectStore((s) => s.setSheetScale);
  const setTool = useUiStore((s) => s.setTool);
  if (!sheet) return null;

  const scale = sheet.scale;
  const applyToAll = () => {
    const ids = useProjectStore.getState().project?.sheets.map((s) => s.id) ?? [];
    setSheetScale(ids, scale);
  };

  return (
    <section className="panel">
      <div className="panel-title">Scale · {sheet.name}</div>
      {scale ? (
        <div className="scale-current">{scale.label}</div>
      ) : (
        <div className="scale-missing">No scale set. Lengths show in paper inches.</div>
      )}
      <div className="scale-actions">
        <button onClick={() => setTool('calibrate')} title="Click two points of a known dimension">
          Calibrate…
        </button>
        <select
          aria-label="Preset scale"
          value={scale?.source === 'preset' ? scale.presetId : ''}
          onChange={(e) => {
            const p = findPreset(e.target.value);
            if (!p) return;
            setSheetScale([sheet.id], {
              realInchesPerPoint: presetToRealInchesPerPoint(p),
              source: 'preset',
              presetId: p.id,
              label: p.label,
            });
          }}
        >
          <option value="" disabled>
            Preset scale…
          </option>
          {PRESET_SCALES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </div>
      {scale && sheetCount > 1 && (
        <button className="link-button" onClick={applyToAll}>
          Use this scale on all {sheetCount} sheets
        </button>
      )}
      <p className="panel-note">
        Presets assume a full-size PDF. For half-size sets, or to double-check, calibrate against a
        long known dimension.
      </p>
    </section>
  );
}
