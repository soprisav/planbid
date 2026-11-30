import { useState } from 'react';
import { distance } from '../core/geometry';
import { POINTS_PER_INCH, scaleFromCalibration } from '../core/scale';
import { formatFeetInches, parseLength } from '../core/units';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';

export function CalibrateDialog() {
  const pending = useUiStore((s) => s.pendingCalibration);
  if (!pending) return null;
  // Keyed so the form resets for each new calibration.
  return <CalibrateForm key={`${pending.a.x},${pending.a.y},${pending.b.x},${pending.b.y}`} />;
}

function CalibrateForm() {
  const pending = useUiStore((s) => s.pendingCalibration)!;
  const close = () => useUiStore.getState().setPendingCalibration(null);
  const sheetCount = useProjectStore((s) => s.project?.sheets.length ?? 0);
  const [text, setText] = useState('');
  const [allSheets, setAllSheets] = useState(false);

  const inches = parseLength(text);
  const paperIn = distance(pending.a, pending.b) / POINTS_PER_INCH;
  const valid = inches !== null && inches > 0;

  const apply = () => {
    if (!valid) return;
    const project = useProjectStore.getState().project;
    if (!project) return;
    const scale = {
      realInchesPerPoint: scaleFromCalibration(pending.a, pending.b, inches),
      source: 'calibrated' as const,
      label: `Calibrated (${formatFeetInches(inches)} over ${paperIn.toFixed(2)}" paper)`,
      calibration: { a: pending.a, b: pending.b, realInches: inches },
    };
    const ids = allSheets ? project.sheets.map((s) => s.id) : [pending.sheetId];
    useProjectStore.getState().setSheetScale(ids, scale);
    close();
    useUiStore.getState().setTool('measure');
  };

  return (
    <div className="dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <form
        className="dialog"
        role="dialog"
        aria-labelledby="cal-title"
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
        onKeyDown={(e) => e.key === 'Escape' && close()}
      >
        <h2 id="cal-title">Set scale</h2>
        <p className="panel-note">
          You picked {paperIn.toFixed(2)}" on paper. What is that distance in real life?
        </p>
        <label>
          Real distance
          <input
            autoFocus
            inputMode="text"
            placeholder={`e.g. 24'-6"`}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <div className={`parse-preview ${text && !valid ? 'error' : ''}`}>
          {text === ''
            ? `Feet, inches or both: 24' · 24'-6" · 6 1/2" · 24.5`
            : valid
              ? `= ${formatFeetInches(inches)}`
              : "Can't read that distance"}
        </div>
        {sheetCount > 1 && (
          <label className="checkbox">
            <input
              type="checkbox"
              checked={allSheets}
              onChange={(e) => setAllSheets(e.target.checked)}
            />
            Apply to all {sheetCount} sheets
          </label>
        )}
        <div className="dialog-actions">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={!valid}>
            Set scale
          </button>
        </div>
      </form>
    </div>
  );
}
