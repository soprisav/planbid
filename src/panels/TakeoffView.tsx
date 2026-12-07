/**
 * The Publish window (toolbar "Publish"): marked-up PDF, device counts, cable footage and the symbol legend for
 * the whole project or a filtered part of it, each downloadable as CSV.
 */

import { CloseIcon } from './Icons';
import { useEffect, useState } from 'react';
import { downloadText, safeFileName } from '../app/download';
import { toCsv, type Cell } from '../core/csv';
import {
  NO_FILTER,
  NONE,
  cableList,
  cableSummary,
  deviceList,
  deviceSummary,
  filterDevices,
  filterOptions,
  filterRuns,
  filterConnections,
  connectionList,
  legend,
  legendTable,
  type ReportFilter,
  type SymbolLookup,
  type Table,
} from '../model/report';
import type { CableType, Trade } from '../model/types';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { getSymbol, PLAN_LIBRARIES } from '../symbols/library';
import { PdfExportPanel } from './PdfExportPanel';
import { SymbolIcon } from './SymbolIcon';

const lookup: SymbolLookup = (id) => {
  const s = getSymbol(id);
  return s ? { def: s, techOptions: s.techOptions } : undefined;
};

type Tab = 'devices' | 'cables' | 'connections' | 'legend' | 'pdf';

export function TakeoffView() {
  const open = useUiStore((s) => s.takeoffOpen);
  const setOpen = useUiStore((s) => s.setTakeoffOpen);
  const project = useProjectStore((s) => s.project);
  const activeSheetId = useUiStore((s) => s.activeSheetId);
  const [tab, setTab] = useState<Tab>('pdf');
  const [detail, setDetail] = useState(false);
  const [filter, setFilter] = useState<ReportFilter>(NO_FILTER);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Close only the window; don't let Esc also reach the app's shortcuts.
      e.stopImmediatePropagation();
      setOpen(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, setOpen]);

  if (!open || !project) return null;

  const devices = filterDevices(project, filter);
  const runs = filterRuns(project, filter);
  const connections = filterConnections(project, filter);
  const { rooms, racks, systems } = filterOptions(project);
  const set = (patch: Partial<ReportFilter>) => setFilter((f) => ({ ...f, ...patch }));
  const filtered = JSON.stringify(filter) !== JSON.stringify(NO_FILTER);

  // The file name says what's in it: project, table, and any filter.
  const scope = [
    filter.sheetId !== 'all' && project.sheets.find((s) => s.id === filter.sheetId)?.name,
    filter.room !== 'all' && filter.room,
    filter.rack !== 'all' && filter.rack,
    filter.system !== 'all' && filter.system,
    filter.trade !== 'all' && PLAN_LIBRARIES.find((l) => l.trade === filter.trade)?.name,
  ]
    .filter(Boolean)
    .join(', ');
  const save = (what: string, t: Table) =>
    downloadText(
      safeFileName(`${project.name} - ${what}${scope ? ` (${scope})` : ''}`) + '.csv',
      toCsv(t.columns, t.footer ? [...t.rows, t.footer] : t.rows),
    );

  let body: React.ReactNode;
  if (tab === 'devices') {
    const t = detail ? deviceList(project, devices, lookup) : deviceSummary(devices, lookup);
    body = (
      <>
        <Toolbar
          detail={detail}
          setDetail={setDetail}
          labels={['By type', 'Every device']}
          onSave={() => save(detail ? 'device list' : 'device counts', t)}
          empty={devices.length === 0}
        />
        {devices.length ? <DataTable table={t} /> : <Empty what="devices" filtered={filtered} />}
      </>
    );
  } else if (tab === 'cables') {
    const t = detail ? cableList(project, runs) : cableSummary(project, runs);
    body = (
      <>
        <Toolbar
          detail={detail}
          setDetail={setDetail}
          labels={['By cable type', 'Every run']}
          onSave={() => save(detail ? 'cable runs' : 'cable footage', t)}
          empty={runs.length === 0}
        />
        {runs.length ? <DataTable table={t} /> : <Empty what="cable runs" filtered={filtered} />}
        {runs.length > 0 && (
          <p className="panel-note">
            Footage includes each run's slack and per-run allowance, rounded up to whole feet.
          </p>
        )}
      </>
    );
  } else if (tab === 'connections') {
    const t = connectionList(project, connections, lookup);
    body = (
      <>
        <div className="takeoff-actions">
          <span className="panel-note">
            Lines between boxes on schematic pages, with the cable label to write on each.
          </span>
          <button onClick={() => save('connections', t)} disabled={connections.length === 0}>
            Download CSV
          </button>
        </div>
        {connections.length ? (
          <DataTable table={t} />
        ) : (
          <Empty what="connections" filtered={filtered} />
        )}
      </>
    );
  } else if (tab === 'pdf') {
    body = <PdfExportPanel project={project} />;
  } else {
    const l = legend(devices, runs, project.cableTypes, lookup);
    body = (
      <>
        <div className="takeoff-actions">
          <span className="panel-note">
            ANSI/J-STD-710 asks every drawing that uses symbol letters to include a legend that
            defines them.
          </span>
          <button onClick={() => save('legend', legendTable(l))} disabled={!l.symbols.length}>
            Download CSV
          </button>
        </div>
        {l.symbols.length === 0 && l.cableTypes.length === 0 ? (
          <Empty what="symbols" filtered={filtered} />
        ) : (
          <div className="legend-grid">
            <section>
              <h3>Symbols</h3>
              <table className="report-table">
                <tbody>
                  {l.symbols.map((s) => {
                    const sym = getSymbol(s.id);
                    return (
                      <tr key={s.id}>
                        <td className="legend-icon">
                          {sym && <SymbolIcon symbol={sym} size={30} attrs={s.attrs} />}
                        </td>
                        <td>{s.name}</td>
                        <td className="muted">{s.category}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
            {l.codes.length > 0 && (
              <section>
                <h3>Symbol letters</h3>
                <table className="report-table">
                  <thead>
                    <tr>
                      <th>Where</th>
                      <th>Code</th>
                      <th>Meaning</th>
                      <th>Used on</th>
                    </tr>
                  </thead>
                  <tbody>
                    {l.codes.map((c) => (
                      <tr key={`${c.position}:${c.code}`}>
                        <td className="muted">{POSITION[c.position]}</td>
                        <td>
                          <strong>{c.code}</strong>
                        </td>
                        <td className={c.meaning ? '' : 'error-text'}>
                          {c.meaning ?? 'Not a standard code: explain it on your legend'}
                        </td>
                        <td className="muted">{c.usedOn.join(', ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
            {l.cableTypes.length > 0 && (
              <section>
                <h3>Cables</h3>
                <table className="report-table">
                  <tbody>
                    {l.cableTypes.map((t) => (
                      <tr key={t.id}>
                        <td className="legend-icon">
                          <CableSwatch type={t} />
                        </td>
                        <td>{t.name}</td>
                        <td className="muted">Labels {t.labelPrefix}-001…</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
          </div>
        )}
      </>
    );
  }

  return (
    <div
      className="takeoff-backdrop"
      onPointerDown={(e) => e.target === e.currentTarget && setOpen(false)}
    >
      <div className="takeoff" role="dialog" aria-modal="true" aria-label="Publish">
        <header className="takeoff-header">
          <h2>Publish · {project.name}</h2>
          <button
            className="icon-tool dialog-close"
            onClick={() => setOpen(false)}
            aria-label="Close"
            title="Close (Esc)"
          >
            <CloseIcon size={16} />
          </button>
        </header>
        <div className="segmented takeoff-tabs" role="tablist">
          {(
            [
              ['pdf', 'PDF'],
              ['devices', `Devices (${devices.reduce((n, d) => n + d.quantity, 0)})`],
              ['cables', `Cables (${runs.length})`],
              // Only once a schematic has lines.
              ...(project.connections.length
                ? [['connections', `Connections (${connections.length})`] as const]
                : []),
              ['legend', 'Legend'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              className={tab === id ? 'active' : ''}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
        {/* The PDF has its own sheet choice; room/system filters don't apply to drawings. */}
        {tab !== 'pdf' && (
          <div className="takeoff-filters">
            <Select
              label="Sheet"
              value={filter.sheetId}
              onChange={(v) => set({ sheetId: v })}
              options={[
                ['all', 'All sheets'],
                ...(activeSheetId ? [[activeSheetId, 'This sheet'] as [string, string]] : []),
                ...project.sheets
                  .filter((s) => s.id !== activeSheetId)
                  .map((s): [string, string] => [s.id, s.name]),
              ]}
            />
            <Select
              label="Room"
              value={filter.room}
              onChange={(v) => set({ room: v })}
              options={[
                ['all', 'All rooms'],
                ...rooms.map((r): [string, string] => [r, r === NONE ? 'No room' : r]),
              ]}
            />
            {racks.length > 0 && (
              <Select
                label="Rack"
                value={filter.rack}
                onChange={(v) => set({ rack: v })}
                options={[
                  ['all', 'All racks'],
                  ...racks.map((r): [string, string] => [r, r === NONE ? 'No rack' : r]),
                ]}
              />
            )}
            <Select
              label="System"
              value={filter.system}
              onChange={(v) => set({ system: v })}
              options={[
                ['all', 'All systems'],
                ...systems.map((s): [string, string] => [s, s === NONE ? 'No system' : s]),
              ]}
            />
            <Select
              label="Trade"
              value={filter.trade}
              onChange={(v) => set({ trade: v as Trade | 'all' })}
              options={[
                ['all', 'All trades'],
                ...PLAN_LIBRARIES.map((l): [string, string] => [l.trade, l.name]),
              ]}
            />
            {filtered && (
              <button className="link-button" onClick={() => setFilter(NO_FILTER)}>
                Clear filters
              </button>
            )}
          </div>
        )}
        <div className="takeoff-body">{body}</div>
      </div>
    </div>
  );
}

const POSITION = {
  M: 'Mount (top left)',
  T: 'Tech (top right)',
  T2: 'Tech 2 (bottom right)',
  X: 'Schedule (bottom left)',
};

function Toolbar({
  detail,
  setDetail,
  labels,
  onSave,
  empty,
}: {
  detail: boolean;
  setDetail: (d: boolean) => void;
  labels: [string, string];
  onSave: () => void;
  empty: boolean;
}) {
  return (
    <div className="takeoff-actions">
      <div className="segmented" role="radiogroup">
        {labels.map((l, i) => (
          <button
            key={l}
            role="radio"
            aria-checked={detail === (i === 1)}
            className={detail === (i === 1) ? 'active' : ''}
            onClick={() => setDetail(i === 1)}
          >
            {l}
          </button>
        ))}
      </div>
      <button onClick={onSave} disabled={empty} title="Opens in Excel, Numbers or Google Sheets">
        Download CSV
      </button>
    </div>
  );
}

function DataTable({ table }: { table: Table }) {
  const numeric = table.columns.map(
    (_, i) =>
      table.rows.some((r) => typeof r[i] === 'number') &&
      table.rows.every((r) => r[i] === null || typeof r[i] === 'number'),
  );
  const show = (v: Cell) =>
    v === null || v === undefined ? '–' : typeof v === 'number' ? v.toLocaleString('en-US') : v;
  return (
    <div className="report-scroll">
      <table className="report-table">
        <thead>
          <tr>
            {table.columns.map((c, i) => (
              <th key={c} className={numeric[i] ? 'num' : ''}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j} className={numeric[j] ? 'num' : ''}>
                  {show(v)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {table.footer && (
          <tfoot>
            <tr>
              {table.footer.map((v, j) => (
                <td key={j} className={numeric[j] ? 'num' : ''}>
                  {show(v)}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <label className="field">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

function Empty({ what, filtered }: { what: string; filtered: boolean }) {
  return (
    <p className="panel-note">
      No {what} {filtered ? 'match these filters.' : 'yet.'}
    </p>
  );
}

function CableSwatch({ type }: { type: CableType }) {
  return (
    <svg width="30" height="10" aria-hidden="true">
      <line
        x1="2"
        y1="5"
        x2="28"
        y2="5"
        stroke={type.color}
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray={type.dash?.join(' ')}
      />
    </svg>
  );
}
