import { useState } from 'react';
import type { Device } from '../model/types';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { getSymbol } from '../symbols/library';
import { SymbolIcon } from './SymbolIcon';

/** Properties of the selected device. Edits save when you leave a field (one undo step each). */
export function DevicePanel() {
  const selectedId = useUiStore((s) => s.selectedId);
  // Only while selecting: while placing symbols the palette should stay put.
  const selecting = useUiStore((s) => s.tool === 'select');
  const device = useProjectStore((s) => s.project?.devices.find((d) => d.id === selectedId));
  const devices = useProjectStore((s) => s.project?.devices);
  if (!device || !selecting) return null;
  const symbol = getSymbol(device.symbolId);
  const rooms = [...new Set((devices ?? []).map((d) => d.room).filter(Boolean))] as string[];
  const systems = [...new Set((devices ?? []).map((d) => d.system).filter(Boolean))] as string[];
  // Keyed by device so fields reset when the selection changes.
  return (
    <DeviceForm
      key={device.id}
      device={device}
      symbolName={symbol?.name ?? device.symbolId}
      icon={symbol ? <SymbolIcon symbol={symbol} size={32} /> : null}
      defaultLabor={symbol?.defaultLaborHours ?? null}
      rooms={rooms}
      systems={systems}
    />
  );
}

function DeviceForm({
  device,
  symbolName,
  icon,
  defaultLabor,
  rooms,
  systems,
}: {
  device: Device;
  symbolName: string;
  icon: React.ReactNode;
  defaultLabor: number | null;
  rooms: string[];
  systems: string[];
}) {
  const update = useProjectStore((s) => s.updateDevice);
  const remove = useProjectStore((s) => s.removeDevice);
  const select = useUiStore((s) => s.select);
  const set = (patch: Partial<Device>) => update(device.id, patch);
  const text = (v: string) => (v.trim() ? v.trim() : null);

  return (
    <section className="panel device-panel">
      <div className="device-heading">
        {icon}
        <div>
          <div className="panel-title">Selected device</div>
          <div className="device-name">{symbolName}</div>
        </div>
      </div>
      <Field
        label="Tag"
        value={device.tag}
        onCommit={(v) => set({ tag: v.trim() || device.tag })}
      />
      <Field
        label="Room"
        value={device.room ?? ''}
        list="device-room-options"
        onCommit={(v) => set({ room: text(v) })}
      />
      <Field
        label="System"
        value={device.system ?? ''}
        list="device-system-options"
        onCommit={(v) => set({ system: text(v) })}
      />
      <Field
        label="Manufacturer"
        value={device.manufacturer ?? ''}
        onCommit={(v) => set({ manufacturer: text(v) })}
      />
      <Field label="Model" value={device.model ?? ''} onCommit={(v) => set({ model: text(v) })} />
      <div className="field-row">
        <Field
          label="Qty"
          type="number"
          value={String(device.quantity)}
          onCommit={(v) => {
            const n = Math.round(Number(v));
            if (Number.isFinite(n) && n >= 1) set({ quantity: n });
          }}
        />
        <Field
          label="Labor hrs"
          type="number"
          value={device.laborHours === null ? '' : String(device.laborHours)}
          placeholder={defaultLabor === null ? '' : `${defaultLabor} (default)`}
          onCommit={(v) => {
            if (!v.trim()) return set({ laborHours: null });
            const n = Number(v);
            if (Number.isFinite(n) && n >= 0) set({ laborHours: n });
          }}
        />
      </div>
      <Field label="Notes" multiline value={device.notes} onCommit={(v) => set({ notes: v })} />
      <div className="device-actions">
        <button
          onClick={() => set({ rotation: (device.rotation + 270) % 360 })}
          title="Rotate left (Shift+R)"
          aria-label="Rotate left"
        >
          ⟲
        </button>
        <button
          onClick={() => set({ rotation: (device.rotation + 90) % 360 })}
          title="Rotate right (R)"
          aria-label="Rotate right"
        >
          ⟳
        </button>
        <span className="panel-note">{device.rotation}°</span>
        <button
          className="device-delete"
          onClick={() => {
            remove(device.id);
            select(null);
          }}
        >
          Delete
        </button>
      </div>
      <datalist id="device-room-options">
        {rooms.map((r) => (
          <option key={r} value={r} />
        ))}
      </datalist>
      <datalist id="device-system-options">
        {systems.map((r) => (
          <option key={r} value={r} />
        ))}
      </datalist>
    </section>
  );
}

/** A text field that saves on blur or Enter, so typing isn't one undo step per letter. */
function Field({
  label,
  value,
  onCommit,
  type = 'text',
  placeholder,
  list,
  multiline,
}: {
  label: string;
  value: string;
  onCommit: (v: string) => void;
  type?: string;
  placeholder?: string;
  list?: string;
  multiline?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    // The stored value changed underneath us (undo, another edit): show it.
    setLastValue(value);
    setDraft(value);
  }
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  const common = {
    value: draft,
    placeholder,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setDraft(e.target.value),
    onBlur: commit,
  };
  return (
    <label className="field">
      {label}
      {multiline ? (
        <textarea rows={2} {...common} />
      ) : (
        <input
          type={type}
          list={list}
          min={type === 'number' ? 0 : undefined}
          step={type === 'number' ? 'any' : undefined}
          {...common}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') {
              setDraft(value);
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
      )}
    </label>
  );
}
