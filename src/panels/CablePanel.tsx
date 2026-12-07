/**
 * Cable panels:
 * - CablePanel: with the Cable tool, pick the cable type and set the default
 *   allowances; or, with a run selected, edit that run.
 * - CableTotals: footage per cable type, this sheet and the whole project.
 */

import { connectionsOnPage } from '../model/connection';
import { portsInUse } from '../model/ports';
import { blockPorts } from '../tools/schematicTool';
import { useState } from 'react';
import { formatFeetRoundedUp } from '../core/cable';
import { formatFeetInches } from '../core/units';
import { cableTotals, runFootage } from '../model/cable';
import { newId } from '../model/factories';
import { isSchematic } from '../model/schematic';
import type { CableRun, CableType, Connection, Project } from '../model/types';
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
  const connection = useProjectStore((s) =>
    s.project?.connections.find((c) => c.id === selectedId),
  );
  const onSchematic = isSchematic(useActiveSheet());
  if (tool === 'cable') return <DrawPanel connecting={onSchematic} />;
  if (tool === 'select' && run) return <RunPanel key={run.id} run={run} />;
  if (tool === 'select' && connection) {
    return <ConnectionPanel key={connection.id} connection={connection} />;
  }
  return null;
}

/** With the Cable tool: pick the type (plans also set allowances; schematic lines have no length). */
function DrawPanel({ connecting }: { connecting: boolean }) {
  const project = useProjectStore((s) => s.project);
  useUiStore((s) => s.activeCableTypeId);
  const pick = useUiStore((s) => s.pickCableType);
  const updateSettings = useProjectStore((s) => s.updateSettings);
  const [editing, setEditing] = useState(false);
  if (!project) return null;
  const active = activeCableType();
  return (
    <section className="panel">
      <div className="panel-title">{connecting ? 'Connect' : 'Cable'}</div>
      {connecting && (
        <p className="panel-note">
          Pick the cable, then click the box the signal comes from and the box it goes to. Lines
          share labels with your plan's cable runs.
        </p>
      )}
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
      {!connecting && (
        <>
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
        </>
      )}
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
        // Plan runs and schematic connections both use the type.
        const used =
          project.cableRuns.filter((r) => r.cableTypeId === t.id).length +
          project.connections.filter((c) => c.cableTypeId === t.id).length;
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
              title={used ? `Used by ${used} cable${used > 1 ? 's' : ''}` : 'Remove'}
              onClick={() =>
                setError(
                  remove(t.id)
                    ? null
                    : `${t.name} is used by ${used} cable${used > 1 ? 's' : ''} (runs or schematic lines). Change or delete those first.`,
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

/**
 * The port at one end of a connection: type a name, or pick from the device's
 * usual ports (ones already used on that box are marked).
 */
function PortField({
  label,
  connection: c,
  end,
  onCommit,
}: {
  label: string;
  connection: Connection;
  end: 'from' | 'to';
  onCommit: (v: string) => void;
}) {
  const blockId = end === 'from' ? c.fromBlockId : c.toBlockId;
  const ports = blockPorts(blockId);
  const connections = useProjectStore((s) => s.project?.connections ?? []);
  const used = portsInUse(connections, blockId, c.id);
  const listId = `ports-${c.id}-${end}`;
  return (
    <>
      <Field
        label={label}
        value={(end === 'from' ? c.fromPort : c.toPort) ?? ''}
        placeholder={ports.length ? 'Pick or type' : 'e.g. HDMI In 1'}
        list={ports.length ? listId : undefined}
        onCommit={onCommit}
      />
      {ports.length > 0 && (
        <datalist id={listId}>
          {ports.map((p) => (
            <option key={p} value={p}>
              {used.has(p.toLowerCase()) ? 'in use' : ''}
            </option>
          ))}
        </datalist>
      )}
    </>
  );
}

/** A line between two boxes on a schematic page. */
function ConnectionPanel({ connection: c }: { connection: Connection }) {
  const sectionRef = useRevealDetails<HTMLElement>();
  const project = useProjectStore((s) => s.project);
  const update = useProjectStore((s) => s.updateConnection);
  const removeItems = useProjectStore((s) => s.removeItems);
  const select = useUiStore((s) => s.select);
  if (!project) return null;
  const set = (patch: Partial<Connection>) => update(c.id, patch);
  const tagOf = (blockId: string) => {
    const b = project.schematicBlocks.find((x) => x.id === blockId);
    return project.devices.find((d) => d.id === b?.deviceId)?.tag || 'a box';
  };
  const pageOf = (blockId: string) => {
    const b = project.schematicBlocks.find((x) => x.id === blockId);
    return project.sheets.find((s) => s.id === b?.sheetId)?.name ?? '';
  };
  const fromPage = pageOf(c.fromBlockId);
  const toPage = pageOf(c.toBlockId);
  const crosses = fromPage !== toPage;
  return (
    <section ref={sectionRef} className="panel device-panel">
      <div className="panel-title">Selected connection</div>
      <div className="cable-ends panel-note">
        From <strong>{tagOf(c.fromBlockId)}</strong>
        {crosses && ` (${fromPage})`} to <strong>{tagOf(c.toBlockId)}</strong>
        {crosses && ` (${toPage})`}
      </div>
      <div className="field-row">
        <PortField
          label={`${tagOf(c.fromBlockId)} port`}
          connection={c}
          end="from"
          onCommit={(v) => set({ fromPort: v.trim() || undefined })}
        />
        <PortField
          label={`${tagOf(c.toBlockId)} port`}
          connection={c}
          end="to"
          onCommit={(v) => set({ toPort: v.trim() || undefined })}
        />
      </div>
      <Field
        label="Label"
        value={c.label}
        onCommit={(v) => set({ label: v.trim().toUpperCase() })}
      />
      <label className="field">
        Cable type
        <select value={c.cableTypeId} onChange={(e) => set({ cableTypeId: e.target.value })}>
          {project.cableTypes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <Field label="Notes" multiline value={c.notes} onCommit={(v) => set({ notes: v })} />
      <div className="device-actions">
        <button
          onClick={() =>
            set({
              fromBlockId: c.toBlockId,
              toBlockId: c.fromBlockId,
              fromPort: c.toPort,
              toPort: c.fromPort,
              offset: undefined,
            })
          }
          title="Swap which end the signal comes from (the arrow points the other way)"
        >
          Reverse
        </button>
        {!!c.offset && (
          <button
            onClick={() => set({ offset: undefined })}
            title="Put the line back where it was routed"
          >
            Straighten
          </button>
        )}
        <button
          className="device-delete"
          onClick={() => {
            removeItems([c.id]);
            select(null);
          }}
        >
          Delete
        </button>
      </div>
      <p className="panel-note">
        {crosses
          ? 'This line continues on another page: double-click its flag to go there.'
          : "Drag the line's middle to move it out of the way of others."}
      </p>
    </section>
  );
}

/** The connections on this schematic page, by label; click one to select it. */
export function ConnectionList() {
  const sheet = useActiveSheet();
  const project = useProjectStore((s) => s.project);
  const selectedId = useUiStore((s) => s.selectedId);
  const focus = useUiStore((s) => s.focusDevice);
  if (!sheet || !project) return null;
  const mine = connectionsOnPage(project, sheet.id).sort((a, b) =>
    a.label.localeCompare(b.label, undefined, { numeric: true }),
  );
  const block = (id: string) => project.schematicBlocks.find((b) => b.id === id);
  const tag = (id: string) => project.devices.find((d) => d.id === block(id)?.deviceId)?.tag || '?';
  const end = (id: string, port?: string) => (port ? `${tag(id)} ${port}` : tag(id));
  return (
    <section className="panel">
      <div className="panel-title">Connections on this page</div>
      {mine.length === 0 ? (
        <p className="panel-note">
          None yet. Pick Connect (W), then click the box the signal comes from and the box it goes
          to.
        </p>
      ) : (
        <ul className="measure-list">
          {mine.map((c) => {
            const type = project.cableTypes.find((t) => t.id === c.cableTypeId);
            const from = block(c.fromBlockId);
            return (
              <li key={c.id} className={c.id === selectedId ? 'selected' : ''}>
                <button
                  className="measure-row connection-row"
                  onClick={() => from && focus(sheet.id, c.id, from.position)}
                >
                  {type && <Swatch type={type} />}
                  <span className="measure-value">
                    {c.label || 'No label'}
                    <span className="measure-detail">
                      {end(c.fromBlockId, c.fromPort)} → {end(c.toBlockId, c.toPort)} ·{' '}
                      {type?.name ?? 'cable'}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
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
