import { clearLabelCheck, runLabelCheck, useLabelCheck } from '../app/labelCheck';
import { isSchematic } from '../model/schematic';
import type { Clash, DevicePart } from '../core/clearSpace';
import type { Device } from '../model/types';
import { useProjectStore } from '../store/projectStore';
import { useActiveSheet } from '../store/selectors';
import { useUiStore } from '../store/uiStore';

/**
 * Label check: lists devices whose letters or tag cover the plan's own text or
 * run into other devices, so they can be nudged clear before the drawing goes out. Click a row to jump
 * to the device.
 */
export function LabelCheckPanel() {
  const sheet = useActiveSheet();
  const project = useProjectStore((s) => s.project);
  const { running, results, checkedAgainst, error } = useLabelCheck();
  const selectedId = useUiStore((s) => s.selectedId);
  const focusDevice = useUiStore((s) => s.focusDevice);
  if (!sheet || !project || project.devices.length === 0) return null;

  // Schematic pages have no plan text to cover.
  const sheetsWithDevices = project.sheets.filter(
    (s) => !isSchematic(s) && project.devices.some((d) => d.sheetId === s.id),
  );
  const sheetName = (id: string) => project.sheets.find((s) => s.id === id)?.name ?? '?';
  const devices = new Map(project.devices.map((d) => [d.id, d]));
  const clashes = (results ?? []).flatMap((r) =>
    r.clashes.flatMap((c) => {
      const d = devices.get(c.deviceId);
      return d ? [{ ...c, device: d, sheetId: r.sheetId }] : [];
    }),
  );
  const scanned = (results ?? []).filter((r) => r.noText);
  const checkedCount = (results ?? []).reduce((n, r) => n + r.checked, 0);
  const manySheets = new Set((results ?? []).map((r) => r.sheetId)).size > 1;
  const stale = results && checkedAgainst !== project;

  return (
    <section className="panel">
      <div className="panel-title">Label check</div>
      <p className="panel-note">
        Finds devices whose letters or tag cover plan text (dimensions, room names, tags) or run
        into other devices.
      </p>
      <div className="scale-actions">
        <button
          onClick={() => runLabelCheck([sheet])}
          disabled={running || isSchematic(sheet)}
          title="Check the devices on this sheet"
        >
          Check this sheet
        </button>
        {sheetsWithDevices.length > 1 && (
          <button
            onClick={() => runLabelCheck(sheetsWithDevices)}
            disabled={running}
            title={`Check the devices on all ${sheetsWithDevices.length} sheets that have them`}
          >
            Check all sheets
          </button>
        )}
        {results && !running && (
          <button className="link-button" onClick={clearLabelCheck}>
            Clear
          </button>
        )}
      </div>
      {running && <p className="panel-note">Checking…</p>}
      {error && <p className="panel-note warn">{error}</p>}
      {results && !running && (
        <>
          {stale && (
            <p className="panel-note warn">
              The project changed since this check. Check again to be sure.
            </p>
          )}
          <p className="panel-note">
            {clashes.length === 0
              ? `All clear: ${plural(checkedCount, 'device')} checked.`
              : `${plural(clashes.length, 'device')} of ${checkedCount} need a look. Click one to go to it, then move it or its letters.`}
          </p>
          {clashes.length > 0 && (
            <ul className="measure-list label-check-list">
              {clashes.map((c) => (
                <li key={c.deviceId} className={c.deviceId === selectedId ? 'selected' : ''}>
                  <button
                    className="measure-row"
                    onClick={() => focusDevice(c.sheetId, c.deviceId, c.device.position)}
                  >
                    <span className="measure-value">
                      {c.device.tag || 'Device'}
                      {(manySheets || c.sheetId !== sheet.id) && (
                        <span className="measure-detail">{sheetName(c.sheetId)}</span>
                      )}
                      {problems(c, devices).map((line, i) => (
                        <span key={i} className="measure-detail label-check-covered">
                          {line}
                        </span>
                      ))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {scanned.length > 0 && (
            <p className="panel-note">
              Plan text not checked (scanned, no text), devices only:{' '}
              {scanned.map((r) => sheetName(r.sheetId)).join(', ')}
            </p>
          )}
        </>
      )}
    </section>
  );
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** "12'-6"", "BEDROOM 2" and 3 more */
function quoteList(items: string[]): string {
  const shown = items.slice(0, 3).map((t) => `“${t}”`);
  const more = items.length - shown.length;
  return shown.join(', ') + (more > 0 ? ` and ${more} more` : '');
}

/** One plain sentence per problem with a device. */
function problems(c: Clash, devices: Map<string, Device>): string[] {
  const out: string[] = [];
  if (c.covered.length) out.push(`${c.labels.join(', ')} covers ${quoteList(c.covered)}`);
  for (const r of c.repeats)
    out.push(`“${r}” is the same as the plan tag under it: consider clearing it`);
  for (const o of c.overlaps) {
    const other = devices.get(o.otherId);
    if (!other) continue;
    const name = other.tag || 'another device';
    out.push(`${capitalize(partName(o.mine))} overlaps ${name}'s ${partName(o.theirs)}`);
  }
  return out;
}

function partName(p: DevicePart): string {
  return p.kind === 'symbol' ? 'symbol' : p.kind === 'tag' ? 'tag' : `letter ${p.text}`;
}

function capitalize(t: string): string {
  return t.charAt(0).toUpperCase() + t.slice(1);
}
