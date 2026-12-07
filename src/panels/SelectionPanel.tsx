/**
 * Shown while several things are selected (Shift+click): what's in the group,
 * and buttons for what you can do to all of it at once.
 */

import { tidyUp } from '../tools/schematicTool';
import { useMemo, useState } from 'react';
import { sharedName, targetReady, type FrameTarget } from '../model/frames';
import { itemsByIds } from '../model/selection';
import type { Device, Id } from '../model/types';
import { applyFrameTarget } from '../tools/schematicTool';
import { FrameChooser } from './FrameChooser';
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
    items.frames.length && plural(items.frames.length, 'frame', 'frames'),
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
      {items.blocks.length > 1 && (
        <button
          className="tidy-button"
          onClick={() =>
            tidyUp(items.blocks[0].sheetId, { blockIds: items.blocks.map((b) => b.id) })
          }
          title="Lays these boxes out the way the signal flows, left to right (Cmd/Ctrl+Z undoes it)"
        >
          Tidy up these boxes
        </button>
      )}
      {items.blocks.length > 0 && (
        <PutInFrame
          sheetId={items.blocks[0].sheetId}
          devices={items.blocks
            .map((b) => project!.devices.find((d) => d.id === b.deviceId))
            .filter((d): d is Device => !!d)}
        />
      )}
    </section>
  );
}

/** Put the selected boxes' devices in a room or rack frame on this page. */
export function PutInFrame({ sheetId, devices }: { sheetId: Id; devices: Device[] }) {
  const [target, setTarget] = useState<FrameTarget>({
    mode: 'new',
    kind: 'room',
    name: sharedName(devices, 'room'),
  });
  return (
    <div className="put-in-frame">
      <div className="panel-note">Put them in a room or rack:</div>
      <FrameChooser
        sheetId={sheetId}
        value={target}
        onChange={setTarget}
        allowNone={false}
        suggest={(kind) => sharedName(devices, kind)}
      />
      <button
        disabled={!targetReady(target)}
        onClick={() =>
          applyFrameTarget(
            target,
            sheetId,
            devices.map((d) => d.id),
          )
        }
        title="Sets their room (or rack) and draws a frame around them"
      >
        Put in frame
      </button>
    </div>
  );
}
