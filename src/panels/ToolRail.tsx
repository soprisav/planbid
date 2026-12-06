import type { ReactNode } from 'react';
import { useProjectStore } from '../store/projectStore';
import { useActiveSheet } from '../store/selectors';
import { PLAN_ONLY_TOOLS, useUiStore, type ToolId } from '../store/uiStore';
import { isSchematic } from '../model/schematic';

/**
 * The left tool rail: Sheets (opens the sheet list) on top, then the tools, undo/redo at the
 * bottom. Icon over a short label, so it reads without hovering and suits a thumb on iPad.
 */

const MEASURE_TOOLS: ToolId[] = ['length', 'polyline', 'area'];

/** Rail buttons. `tools` lists every tool a button stands for (the first is its default). */
const TOOLS: {
  id: string;
  tools: ToolId[];
  label: string;
  key: string;
  title: string;
  icon: ReactNode;
}[] = [
  {
    id: 'select',
    tools: ['select'],
    label: 'Select',
    key: 'V',
    title: 'Select and edit measurements, devices, cables and markups; drag to pan',
    icon: <path d="M6 3l12 9-5.5 1L10 19z" />,
  },
  {
    id: 'calibrate',
    tools: ['calibrate'],
    label: 'Scale',
    key: 'C',
    title: 'Calibrate: set the sheet scale from a known dimension',
    icon: (
      <>
        <path d="M3 12h18" />
        <path d="M3 8v8M21 8v8" />
        <path d="M8 10v4M12 9v6M16 10v4" />
      </>
    ),
  },
  {
    id: 'measure',
    tools: MEASURE_TOOLS,
    label: 'Measure',
    key: 'L',
    title: 'Length (L), polyline (P) or area (A): pick in the panel',
    icon: (
      <>
        <rect x="2.5" y="8" width="19" height="8" rx="1.5" />
        <path d="M6.5 8v3M10.5 8v4M14.5 8v3M18.5 8v4" />
      </>
    ),
  },
  {
    id: 'symbol',
    tools: ['symbol'],
    label: 'Symbols',
    key: 'S',
    title: 'Place device symbols (pick one in the panel)',
    icon: (
      <>
        <rect x="4" y="4" width="16" height="16" rx="2" />
        <circle cx="12" cy="12" r="4" />
      </>
    ),
  },
  {
    id: 'cable',
    tools: ['cable'],
    label: 'Cable',
    key: 'W',
    title: 'Draw cable runs (pick the cable type in the panel)',
    icon: (
      <>
        <circle cx="4.5" cy="17" r="2" />
        <circle cx="19.5" cy="7" r="2" />
        <path d="M6.5 17c4 0 3-10 6-10s2 0 5 0" />
      </>
    ),
  },
  {
    id: 'markup',
    tools: ['markup'],
    label: 'Markup',
    key: 'M',
    title: 'Clouds, arrows, lines, boxes, text and highlights (pick one in the panel)',
    icon: (
      <>
        <path d="M4 20h4L19 9l-4-4L4 16v4z" />
        <path d="M13.5 6.5l4 4" />
      </>
    ),
  },
];

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? '⌘' : 'Ctrl+';

export function ToolRail() {
  const tool = useUiStore((s) => s.tool);
  const setTool = useUiStore((s) => s.setTool);
  const sheetsOpen = useUiStore((s) => !s.sheetsCollapsed);
  const setSheetsCollapsed = useUiStore((s) => s.setSheetsCollapsed);
  const sheet = useActiveSheet();
  const sheetName = sheet?.name;
  const onSchematic = isSchematic(sheet);
  const canUndo = useProjectStore((s) => s.history.past.length > 0);
  const canRedo = useProjectStore((s) => s.history.future.length > 0);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);

  return (
    <nav className="tool-rail" aria-label="Tools">
      <button
        className={`rail-button rail-sheets ${sheetsOpen ? 'open' : ''}`}
        onClick={() => setSheetsCollapsed(sheetsOpen)}
        aria-expanded={sheetsOpen}
        title={sheetsOpen ? 'Hide the sheet list' : 'Show the sheet list'}
      >
        <RailIcon>
          <rect x="7" y="3" width="13" height="16" rx="1.5" />
          <path d="M4 7v12.5A1.5 1.5 0 0 0 5.5 21H16" />
        </RailIcon>
        <span className="rail-label">Sheets</span>
        {sheetName && <span className="rail-current">{sheetName}</span>}
      </button>
      <div className="rail-divider" />
      <div className="rail-tools" role="group" aria-label="Drawing tools">
        {TOOLS.filter((t) => !onSchematic || !PLAN_ONLY_TOOLS.includes(t.tools[0])).map((t) => {
          const active = t.tools.includes(tool);
          // On a schematic page the Symbols button adds devices and head-end gear.
          const label =
            onSchematic && t.id === 'symbol'
              ? 'Devices'
              : onSchematic && t.id === 'cable'
                ? 'Connect'
                : t.label;
          const title =
            onSchematic && t.id === 'symbol'
              ? 'Add devices from your plans and head-end gear to this page'
              : onSchematic && t.id === 'cable'
                ? 'Connect boxes: click where the signal comes from, then where it goes'
                : t.title;
          return (
            <button
              key={t.id}
              className={`rail-button ${active ? 'active' : ''}`}
              aria-pressed={active}
              onClick={() => !active && setTool(t.tools[0])}
              title={`${title} (${t.key})`}
            >
              <RailIcon>{t.icon}</RailIcon>
              <span className="rail-label">{label}</span>
            </button>
          );
        })}
      </div>
      <div className="rail-history" role="group" aria-label="History">
        <button
          className="rail-button rail-small"
          onClick={undo}
          disabled={!canUndo}
          title={`Undo (${MOD}Z)`}
          aria-label="Undo"
        >
          <UndoIcon />
        </button>
        <button
          className="rail-button rail-small"
          onClick={redo}
          disabled={!canRedo}
          title={`Redo (${MOD}${isMac ? '⇧Z' : 'Y'})`}
          aria-label="Redo"
        >
          <UndoIcon flip />
        </button>
      </div>
    </nav>
  );
}

function RailIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="rail-icon"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** Curved arrow back (undo) or, flipped, forward (redo). */
function UndoIcon({ flip = false }: { flip?: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={flip ? { transform: 'scaleX(-1)' } : undefined}
    >
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  );
}
