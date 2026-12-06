/**
 * Cable panels:
 * - CablePanel: with the Cable tool, pick the cable type and set the default
 *   allowances; or, with a run selected, edit that run.
 * - CableTotals: footage per cable type, this sheet and the whole project.
 */

import { useState } from 'react';
import { formatFeetRoundedUp } from '../core/cable';
import { formatFeetInches } from '../core/units';
import { cableTotals, runFootage } from '../model/cable';
import { newId } from '../model/factories';
import type { CableRun, CableType, Project } from '../model/types';
import { useProjectStore } from '../store/projectStore';
import { useActiveSheet } from '../store/selectors';
import { useUiStore } from '../store/uiStore';
import { activeCableType } from '../tools/drawTools';
import { Field } from './Field';
import { CloseIcon } from './Icons';
import { useRevealDetails } from './useRevealDetails';

/** A short sample of the cable's line, in its color and dash. */
function Swatch({ type }: { type: CableType }) {
  return (
    <svg width="26" height="10" aria-hidden="true" style={{ flex: 'none' }}>
      <line
        x1="2"
        y1="5"
        x2="24"
        y2="5"
        stroke={type.color}
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray={type.dash?.join(' ')}
      />
    </svg>
  );
}

const num = (v: string, min = 0): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n >= min ? n : null;
};

export function CablePanel() {
  const tool = useUiStore((s) => s.tool);
  const selectedId = useUiStore((s) => s.selectedId);
  const run = useProjectStore((s) => s.project?.cableRuns.find((r) => r.id === selectedId));
  if (tool === 'cable') return <DrawPanel />;
  if (tool === 'select' && run) return <RunPanel key={run.id} run={run} />;
  return null;
}

function DrawPanel() {
  const project = useProjectStore((s) => s.project);
  useUiStore((s) => s.activeCableTypeId);
  const pick = useUiStore((s) => s.pickCableType);
  const updateSettings = useProjectStore((s) => s.updateSettings);
  const [editing, setEditing] = useState(false);
  if (!project) return null;
  const active = activeCableType();
  return (
    <section className="panel">
      <div className="panel-title">Cable</div>
      {editing ? (
        <TypeEditor project={project} onDone={() => setEditing(false)} />
      ) : (
        <>
          <div className="cable-types" role="radiogroup" aria-label="Cable type">
            {project.cableTypes.map((t) => (
              <button
                key={t.id}
                role="radio"
                aria-checked={t.id === active?.id}
                className={`cable-type ${t.id === active?.id ? 'active' : ''}`}
                onClick={() => pick(t.id)}
              >
                <Swatch type={t} />
                <span className="cable-type-name">{t.name}</span>
                <span className="cable-type-prefix">{t.labelPrefix}-</span>
              </button>
            ))}
          </div>
          <button className="link-button" onClick={() => setEditing(true)}>
            Edit cable types…
          </button>
        </>
      )}
      <div className="panel-note">Every new run gets:</div>
      <div className="field-row">
        <Field
          label="Slack %"
          type="number"
          value={String(project.settings.defaultSlackPercent)}
          title="Extra for routing: up walls, over ceilings, around obstacles"
          onCommit={(v) => {
            const n = num(v);
            if (n !== null) updateSettings({ defaultSlackPercent: n });
          }}
        />
        <Field
          label="Per run, ft"
          type="number"
          value={String(project.settings.defaultEndAllowanceFt)}
          title="Fixed footage per cable: drops and service loops"
          onCommit={(v) => {
            const n = num(v);
            if (n !== null) updateSettings({ defaultEndAllowanceFt: n });
          }}
        />
      </div>
    </section>
  );
}

/** Rename, re-prefix, recolor, add and remove cable types. */
function TypeEditor({ project, onDone }: { project: Project; onDone: () => void }) {
  const update = useProjectStore((s) => s.updateCableType);
  const add = useProjectStore((s) => s.addCableType);
  const remove = useProjectStore((s) => s.removeCableType);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="type-editor">
      {project.cableTypes.map((t) => {
        const used = project.cableRuns.filter((r) => r.cableTypeId === t.id).length;
        return (
          <div key={t.id} className="type-row">
            <input
              type="color"
              aria-label={`${t.name} color`}
              value={t.color}
              onChange={(e) => update(t.id, { color: e.target.value })}
            />
            <Field
              label="Name"
              value={t.name}
              onCommit={(v) => v.trim() && update(t.id, { name: v.trim() })}
            />
            <Field
              label="Prefix"
              value={t.labelPrefix}
              onCommit={(v) => {
                const p = v
                  .trim()
                  .toUpperCase()
                  .replace(/[^A-Z0-9]/g, '')
                  .slice(0, 4);
                if (p) update(t.id, { labelPrefix: p });
              }}
            />
            <button
              className="icon-button"
              aria-label={`Remove ${t.name}`}
              title={used ? `Used by ${used} run${used > 1 ? 's' : ''}` : 'Remove'}
              onClick={() =>
                setError(
                  remove(t.id)
                    ? null
                    : `${t.name} is used by ${used} run${used > 1 ? 's' : ''}. Change or delete those first.`,
                )
              }
            >
              <CloseIcon />
            </button>
          </div>
        );
      })}
      {error && <p className="panel-note error-text">{error}</p>}
      <div className="device-actions">
        <button
          onClick={() =>
            add({
              id: newId(),
              name: 'New cable',
              labelPrefix: 'X',
              color: '#495057',
              productRef: null,
            })
          }
        >
          Add type
        </button>
        <button className="primary" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  );
}

function RunPanel({ run }: { run: CableRun }) {
  const sectionRef = useRevealDetails<HTMLElement>();
  const project = useProjectStore((s) => s.project);
  const update = useProjectStore((s) => s.updateCableRun);
  const remove = useProjectStore((s) => s.removeCableRun);
  const select = useUiStore((s) => s.select);
  const sheet = useActiveSheet();
  if (!project) return null;
  const set = (patch: Partial<CableRun>) => update(run.id, patch);
  const f = runFootage(run, sheet?.id === run.sheetId ? sheet.scale : null);
  const tagOf = (id: string | null) => (id ? project.devices.find((d) => d.id === id)?.tag : null);
  const from = tagOf(run.fromDeviceId);
  const to = tagOf(run.toDeviceId);
  const text = (v: string) => (v.trim() ? v.trim() : null);
  return (
    <section ref={sectionRef} className="panel device-panel">
      <div className="panel-title">Selected cable run</div>
      <Field
        label="Label"
        value={run.label}
        onCommit={(v) => set({ label: v.trim().toUpperCase() })}
      />
      <label className="field">
        Cable type
        <select value={run.cableTypeId} onChange={(e) => set({ cableTypeId: e.target.value })}>
          {project.cableTypes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <div className="field-row">
        <Field
          label="Cables (qty)"
          type="number"
          value={String(run.quantity)}
          onCommit={(v) => {
            const n = Math.round(Number(v));
            if (Number.isFinite(n) && n >= 1) set({ quantity: n });
          }}
        />
        <Field
          label="Slack %"
          type="number"
          value={String(run.slackPercent)}
          onCommit={(v) => {
            const n = num(v);
            if (n !== null) set({ slackPercent: n });
          }}
        />
      </div>
      <div className="field-row">
        <Field
          label="Per run, ft"
          type="number"
          value={String(run.endAllowanceFt)}
          onCommit={(v) => {
            const n = num(v);
            if (n !== null) set({ endAllowanceFt: n });
          }}
        />
        <Field label="Room" value={run.room ?? ''} onCommit={(v) => set({ room: text(v) })} />
      </div>
      <div className="cable-ends panel-note">
        {from || to ? (
          <>
            From <strong>{from ?? 'open end'}</strong> to <strong>{to ?? 'open end'}</strong>
          </>
        ) : (
          'Not attached to a device. Drag an end onto a device to attach it.'
        )}
      </div>
      {f ? (
        <table className="counts-table cable-math">
          <tbody>
            <tr>
              <td>Measured path</td>
              <td>{formatFeetInches(f.path, 1)}</td>
            </tr>
            <tr>
              <td>
                + {run.slackPercent}% slack, + {run.endAllowanceFt}' per run
              </td>
              <td>{formatFeetInches(f.each, 1)}</td>
            </tr>
            <tr>
              <td>
                <strong>Total{run.quantity > 1 ? ` (${run.quantity} cables)` : ''}</strong>
              </td>
              <td>
                <strong>{formatFeetRoundedUp(f.total)}</strong>
              </td>
            </tr>
          </tbody>
        </table>
      ) : (
        <p className="panel-note error-text">Set this sheet's scale to get footage.</p>
      )}
      <Field label="Notes" multiline value={run.notes} onCommit={(v) => set({ notes: v })} />
      <div className="device-actions">
        <span className="panel-note">Drag a dot to reshape</span>
        <button
          className="device-delete"
          onClick={() => {
            remove(run.id);
            select(null);
          }}
        >
          Delete
        </button>
      </div>
    </section>
  );
}

export function CableTotals() {
  const sheet = useActiveSheet();
  const project = useProjectStore((s) => s.project);
  const pick = useUiStore((s) => s.pickCableType);
  if (!sheet || !project || project.cableRuns.length === 0) return null;
  const scaleOf = (id: string) => project.sheets.find((s) => s.id === id)?.scale ?? null;
  const all = cableTotals(project.cableRuns, project.cableTypes, scaleOf);
  const here = cableTotals(
    project.cableRuns.filter((r) => r.sheetId === sheet.id),
    project.cableTypes,
    scaleOf,
  );
  const unscaled = all.reduce((n, r) => n + r.unscaled, 0);
  return (
    <section className="panel">
      <div className="panel-title">Cable totals</div>
      <table className="counts-table">
        <thead>
          <tr>
            <th scope="col">Cable</th>
            <th scope="col" title="Runs in the whole project">
              Runs
            </th>
            <th scope="col" title="Footage on this sheet">
              Sheet
            </th>
            <th scope="col" title="Footage in the whole project, with slack and allowances">
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {all.map((row) => {
            const s = here.find((h) => h.type.id === row.type.id);
            return (
              <tr key={row.type.id}>
                <td>
                  <button
                    className="count-name"
                    onClick={() => pick(row.type.id)}
                    title="Draw more of this cable"
                  >
                    <Swatch type={row.type} />
                    {row.type.name}
                  </button>
                </td>
                <td>{row.runs}</td>
                <td className={s?.total ? '' : 'zero'}>
                  {s?.total ? formatFeetRoundedUp(s.total) : '–'}
                </td>
                <td>{row.total ? formatFeetRoundedUp(row.total) : '–'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {unscaled > 0 && (
        <p className="panel-note error-text">
          {unscaled} run{unscaled > 1 ? 's are' : ' is'} on sheets without a scale and not counted.
        </p>
      )}
    </section>
  );
}
