import { connectionsOnPage } from '../model/connection';
import { useEffect, useRef, type ReactNode } from 'react';
import { FramePanel } from './FramePanel';
import { PageLayout } from './PageLayout';
import { devicesShownOn, isSchematic } from '../model/schematic';
import { useProjectStore } from '../store/projectStore';
import { useActiveSheet } from '../store/selectors';
import { useUiStore, type SideTab, type ToolId } from '../store/uiStore';
import { CablePanel, CableTotals, ConnectionList } from './CablePanel';
import { DeviceCounts } from './DeviceCounts';
import { SelectionPanel } from './SelectionPanel';
import { DevicePanel } from './DevicePanel';
import { LabelCheckPanel } from './LabelCheckPanel';
import { MarkupPanel } from './MarkupPanel';
import { MeasureOptions, MeasurementsPanel } from './MeasurementsPanel';
import { ScalePanel } from './ScalePanel';
import { Chevron } from './SheetNavigator';
import { SchematicPalette } from './SchematicPalette';
import { SymbolPalette } from './SymbolPalette';

/**
 * The right-hand panel. Top: what you're working on now (the selected item, the current tool's
 * options, or the sheet's scale when nothing else applies). Bottom: summary tabs, one at a time.
 */
export function SidePanel() {
  const collapsed = useUiStore((s) => s.panelCollapsed);
  const setCollapsed = useUiStore((s) => s.setPanelCollapsed);
  const tool = useUiStore((s) => s.tool);

  // Picking a tool (other than Select) opens a folded panel: its options live there.
  const lastTool = useRef(tool);
  useEffect(() => {
    if (tool === lastTool.current) return;
    lastTool.current = tool;
    if (tool !== 'select') useUiStore.getState().setPanelCollapsed(false);
  }, [tool]);

  if (collapsed) {
    return (
      <aside className="side-panel side-rail" aria-label="Details">
        <button
          className="rail-toggle"
          onClick={() => setCollapsed(false)}
          title="Show the side panel"
          aria-label="Show the side panel"
          aria-expanded="false"
        >
          <Chevron dir="left" />
        </button>
        <div className="rail-sheet">Details</div>
      </aside>
    );
  }

  return (
    <aside className="side-panel" aria-label="Details">
      <div className="side-panel-header">
        <button
          className="rail-toggle"
          onClick={() => setCollapsed(true)}
          title="Hide the side panel (more room for the drawing)"
          aria-label="Hide the side panel"
          aria-expanded="true"
        >
          <Chevron dir="right" />
        </button>
      </div>
      <div className="side-context">
        <ContextPanels />
      </div>
      <SummaryTabs />
    </aside>
  );
}

/** Each panel decides for itself whether it applies; Scale fills in when none does. */
function ContextPanels() {
  const tool = useUiStore((s) => s.tool);
  const selectedId = useUiStore((s) => s.selectedId);
  const editsSomething = useProjectStore((s) => {
    const p = s.project;
    if (!p || !selectedId) return false;
    return (
      p.devices.some((d) => d.id === selectedId) ||
      p.markups.some((m) => m.id === selectedId) ||
      p.cableRuns.some((r) => r.id === selectedId) ||
      p.schematicBlocks.some((b) => b.id === selectedId) ||
      p.connections.some((c) => c.id === selectedId) ||
      p.schematicFrames.some((f) => f.id === selectedId)
    );
  });
  const group = useUiStore((s) => s.selectedIds.length > 1);
  const onSchematic = isSchematic(useActiveSheet());
  const idle = tool === 'select' && !editsSomething && !group;
  const showScale = !onSchematic && (tool === 'calibrate' || idle);
  return (
    <>
      <SelectionPanel />
      <FramePanel />
      <DevicePanel />
      <MarkupPanel />
      <CablePanel />
      <SymbolPalette />
      <SchematicPalette />
      <MeasureOptions />
      {showScale && <ScalePanel />}
      {onSchematic && idle && <SchematicHelp />}
    </>
  );
}

/** A schematic page with nothing selected: what the page is for and how to fill it. */
function SchematicHelp() {
  const setTool = useUiStore((s) => s.setTool);
  return (
    <section className="panel">
      <div className="panel-title">Schematic page</div>
      <p className="panel-note">
        Show how the system connects: devices from your plans and head-end gear as boxes. Drag a box
        to move it; double-click the page name in the sheet list to rename it.
      </p>
      <PageLayout />
      <div className="scale-actions">
        <button className="primary" onClick={() => setTool('symbol')}>
          Add devices
        </button>
        <button onClick={() => setTool('cable')}>Connect</button>
      </div>
    </section>
  );
}

/** The tab that goes with a tool, so its list is in view while you use it. */
const TAB_FOR_TOOL: Partial<Record<ToolId, SideTab>> = {
  length: 'measure',
  polyline: 'measure',
  area: 'measure',
  cable: 'cables',
  symbol: 'counts',
};

function SummaryTabs() {
  const tab = useUiStore((s) => s.sideTab);
  const setTab = useUiStore((s) => s.setSideTab);
  const tool = useUiStore((s) => s.tool);
  const sheet = useActiveSheet();
  const sheetId = sheet?.id;
  const deviceCount = useProjectStore((s) =>
    s.project && sheetId ? devicesShownOn(s.project, [sheetId]).length : 0,
  );
  const anyDevices = useProjectStore((s) => (s.project?.devices.length ?? 0) > 0);
  const onSchematic = isSchematic(sheet);
  // On a schematic page the tab lists its connections; on a plan, its cable runs.
  const runCount = useProjectStore((s) =>
    !s.project
      ? 0
      : onSchematic
        ? connectionsOnPage(s.project, sheetId ?? '').length
        : s.project.cableRuns.filter((r) => r.sheetId === sheetId).length,
  );
  const anyRuns = useProjectStore((s) => (s.project?.cableRuns.length ?? 0) > 0);
  const measureCount = useProjectStore(
    (s) => s.project?.measurements.filter((m) => m.sheetId === sheetId).length ?? 0,
  );

  // Picking a tool brings its tab forward.
  useEffect(() => {
    const t = TAB_FOR_TOOL[tool];
    if (t) useUiStore.getState().setSideTab(t);
  }, [tool]);

  const tabs: { id: SideTab; label: string; count?: number; title: string }[] = [
    {
      id: 'counts',
      label: 'Counts',
      count: deviceCount,
      title: 'Device counts: this sheet and project',
    },
    { id: 'cables', label: 'Cables', count: runCount, title: 'Cable footage per type' },
    { id: 'measure', label: 'Measure', count: measureCount, title: 'Measurements on this sheet' },
    { id: 'checks', label: 'Checks', title: 'Label check: device letters that cover plan text' },
  ];

  return (
    <div className="side-tabs">
      <div className="side-tab-list" role="tablist" aria-label="Summaries">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            id={`side-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls="side-tab-body"
            className={tab === t.id ? 'selected' : ''}
            onClick={() => setTab(t.id)}
            title={t.title}
          >
            {t.label}
            {!!t.count && <span className="side-tab-count">{t.count}</span>}
          </button>
        ))}
      </div>
      <div
        className="side-tab-body"
        id="side-tab-body"
        role="tabpanel"
        aria-labelledby={`side-tab-${tab}`}
      >
        {tab === 'counts' &&
          (anyDevices ? (
            <DeviceCounts />
          ) : (
            <Empty>No devices yet. Pick Symbols (S) and click on the sheet.</Empty>
          ))}
        {tab === 'cables' && onSchematic && <ConnectionList />}
        {tab === 'cables' &&
          !onSchematic &&
          (anyRuns ? (
            <CableTotals />
          ) : (
            <Empty>No cable runs yet. Pick Cable (W) and click from device to device.</Empty>
          ))}
        {tab === 'measure' && <MeasurementsPanel />}
        {tab === 'checks' &&
          (anyDevices ? (
            <LabelCheckPanel />
          ) : (
            <Empty>
              Once devices are placed, this checks that their letters and tags don't cover plan
              text.
            </Empty>
          ))}
      </div>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <section className="panel">
      <p className="panel-note">{children}</p>
    </section>
  );
}
