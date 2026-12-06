/**
 * Shown while several things are selected (Shift+click): what's in the group,
 * and buttons for what you can do to all of it at once.
 */

import { useMemo } from 'react';
import { itemsByIds } from '../model/selection';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { copySelection, deleteSelection, duplicateSelection } from '../tools/editSelection';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function SelectionPanel() {
  const ids = useUiStore((s) => s.selectedIds);
  const project = useProjectStore((s) => s.project);
  const items = useMemo(() => (project ? itemsByIds(project, ids) : null), [project, ids]);
  if (!items || ids.length < 2) return null;

  const parts = [
    items.devices.length && plural(items.devices.length, 'device', 'devices'),
    items.blocks.length && plural(items.blocks.length, 'device box', 'device boxes'),
    items.connections.length && plural(items.connections.length, 'connection', 'connections'),
    items.cableRuns.length && plural(items.cableRuns.length, 'cable run', 'cable runs'),
    items.markups.length && plural(items.markups.length, 'markup', 'markups'),
    items.measurements.length && plural(items.measurements.length, 'measurement', 'measurements'),
  ].filter(Boolean);

  return (
    <section className="panel">
      <div className="panel-title">{ids.length} selected</div>
      <p className="panel-note">{parts.join(' · ')}</p>
      <p className="panel-note">
        Drag any of them to move them all. Shift+click adds or removes one.
      </p>
      <div className="device-actions">
        <button onClick={copySelection} title="Copy, then paste with Cmd/Ctrl+V">
          Copy
        </button>
        <button onClick={duplicateSelection} title="Duplicate (Cmd/Ctrl+D)">
          Duplicate
        </button>
        <button className="device-delete" onClick={deleteSelection} title="Delete">
          Delete
        </button>
      </div>
    </section>
  );
}
