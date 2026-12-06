/**
 * Picks where boxes go on a schematic page: a room or rack frame already on
 * the page, a new one (named here), or no frame.
 */

import { useMemo } from 'react';
import { namesInUse, type FrameTarget } from '../model/frames';
import type { Id } from '../model/types';
import { useProjectStore } from '../store/projectStore';

const NEW_ROOM = 'new:room';
const NEW_RACK = 'new:rack';

export function FrameChooser({
  sheetId,
  value,
  onChange,
  allowNone,
  suggest,
}: {
  sheetId: Id;
  value: FrameTarget;
  onChange: (t: FrameTarget) => void;
  /** Offer "No frame" (placing boxes); off when the point is to put them in one. */
  allowNone: boolean;
  /** Name to start a new frame with (e.g. the room the devices share). */
  suggest: (kind: 'room' | 'rack') => string;
}) {
  const frames = useProjectStore((s) => s.project?.schematicFrames);
  const devices = useProjectStore((s) => s.project?.devices);
  const onPage = useMemo(
    () => (frames ?? []).filter((f) => f.sheetId === sheetId),
    [frames, sheetId],
  );
  const selectValue =
    value.mode === 'none'
      ? 'none'
      : value.mode === 'existing'
        ? value.frameId
        : value.kind === 'room'
          ? NEW_ROOM
          : NEW_RACK;
  const names = value.mode === 'new' ? namesInUse(devices ?? [], value.kind) : [];
  const listId = `frame-names-${sheetId}`;
  return (
    <div className="frame-chooser">
      <select
        aria-label="Put them in"
        value={selectValue}
        onChange={(e) => {
          const v = e.target.value;
          if (v === 'none') onChange({ mode: 'none' });
          else if (v === NEW_ROOM || v === NEW_RACK) {
            const kind = v === NEW_ROOM ? 'room' : 'rack';
            onChange({ mode: 'new', kind, name: suggest(kind) });
          } else onChange({ mode: 'existing', frameId: v });
        }}
      >
        {allowNone && <option value="none">No frame</option>}
        {onPage.map((f) => (
          <option key={f.id} value={f.id}>
            {f.kind === 'rack' ? 'Rack' : 'Room'}: {f.name}
          </option>
        ))}
        <option value={NEW_ROOM}>New room frame…</option>
        <option value={NEW_RACK}>New rack frame…</option>
      </select>
      {value.mode === 'new' && (
        <>
          <input
            aria-label={value.kind === 'rack' ? 'Rack name' : 'Room name'}
            placeholder={value.kind === 'rack' ? 'Rack name, e.g. Rack 1' : 'Room name'}
            value={value.name}
            list={listId}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
          />
          <datalist id={listId}>
            {names.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </>
      )}
    </div>
  );
}
