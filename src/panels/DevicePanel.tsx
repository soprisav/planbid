import { isSchematic } from '../model/schematic';
import { namesInUse } from '../model/frames';
import type { Device, DeviceAttrs, SchematicBlock } from '../model/types';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { getSymbol, MOUNT_OPTIONS } from '../symbols/library';
import { Field } from './Field';
import { SymbolIcon } from './SymbolIcon';
import { useRevealDetails } from './useRevealDetails';

/** Properties of the selected device. Edits save when you leave a field (one undo step each). */
export function DevicePanel() {
  const selectedId = useUiStore((s) => s.selectedId);
  // Only while selecting: while placing symbols the palette should stay put.
  const selecting = useUiStore((s) => s.tool === 'select');
  // A box on a schematic page stands for its device.
  const block = useProjectStore((s) => s.project?.schematicBlocks.find((b) => b.id === selectedId));
  const deviceId = block?.deviceId ?? selectedId;
  const device = useProjectStore((s) => s.project?.devices.find((d) => d.id === deviceId));
  const devices = useProjectStore((s) => s.project?.devices);
  if (!device || !selecting) return null;
  const symbol = getSymbol(device.symbolId);
  const rooms = [...new Set((devices ?? []).map((d) => d.room).filter(Boolean))] as string[];
  const systems = [...new Set((devices ?? []).map((d) => d.system).filter(Boolean))] as string[];
  const racks = namesInUse(devices ?? [], 'rack');
  // Keyed by device so fields reset when the selection changes.
  return (
    <DeviceForm
      key={block?.id ?? device.id}
      device={device}
      block={block}
      symbolName={symbol?.name ?? device.symbolId}
      icon={symbol ? <SymbolIcon symbol={symbol} size={36} attrs={device.attrs} /> : null}
      techOptions={symbol?.techOptions ?? []}
      sizeLabel={symbol?.sizeLabel}
      defaultLabor={symbol?.defaultLaborHours ?? null}
      rooms={rooms}
      racks={racks}
      systems={systems}
    />
  );
}

function DeviceForm({
  device,
  block,
  symbolName,
  icon,
  defaultLabor,
  rooms,
  racks,
  systems,
  techOptions,
  sizeLabel,
}: {
  device: Device;
  /** Set when the device was selected through its box on a schematic page. */
  block?: SchematicBlock;
  symbolName: string;
  icon: React.ReactNode;
  techOptions: string[];
  sizeLabel?: string;
  defaultLabor: number | null;
  rooms: string[];
  racks: string[];
  systems: string[];
}) {
  const update = useProjectStore((s) => s.updateDevice);
  const remove = useProjectStore((s) => s.removeDevice);
  const removeItems = useProjectStore((s) => s.removeItems);
  const select = useUiStore((s) => s.select);
  const set = (patch: Partial<Device>) => update(device.id, patch);
  const text = (v: string) => (v.trim() ? v.trim() : null);

  const sectionRef = useRevealDetails<HTMLElement>();

  return (
    <section ref={sectionRef} className="panel device-panel">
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
      {sizeLabel && (
        <Field
          label={`${sizeLabel} (in)`}
          type="number"
          value={device.size ? String(device.size) : ''}
          placeholder="e.g. 85"
          title={'Diagonal, in inches. Shows after the tag on the plan: TV-01 · 85"'}
          onCommit={(v) => {
            if (!v.trim()) return set({ size: undefined });
            const n = Number(v);
            if (Number.isFinite(n) && n > 0) set({ size: n });
          }}
        />
      )}
      <AttrFields
        attrs={device.attrs}
        techOptions={techOptions}
        onCommit={(patch) => set({ attrs: { ...device.attrs, ...patch } })}
      />
      <Field
        label="Room"
        value={device.room ?? ''}
        list="device-room-options"
        onCommit={(v) => set({ room: text(v) })}
      />
      <Field
        label="Rack"
        value={device.rack ?? ''}
        list="device-rack-options"
        placeholder="e.g. Rack 1, MDF"
        onCommit={(v) => set({ rack: text(v) })}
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
      <ShownOn device={device} block={block} />
      {block ? (
        <BlockActions
          device={device}
          block={block}
          onRemove={() => {
            removeItems([block.id]);
            select(null);
          }}
        />
      ) : (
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
      )}
      <datalist id="device-room-options">
        {rooms.map((r) => (
          <option key={r} value={r} />
        ))}
      </datalist>
      <datalist id="device-rack-options">
        {racks.map((r) => (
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

/**
 * Where else the device is drawn: its plan sheet and the schematic pages with a
 * box for it, each a button that goes there.
 */
function ShownOn({ device, block }: { device: Device; block?: SchematicBlock }) {
  const sheets = useProjectStore((s) => s.project?.sheets);
  const blocks = useProjectStore((s) => s.project?.schematicBlocks);
  const focus = useUiStore((s) => s.focusDevice);
  const home = sheets?.find((sh) => sh.id === device.sheetId);
  const onPlan = home && !isSchematic(home);
  const boxes = (blocks ?? []).filter((b) => b.deviceId === device.id && b.id !== block?.id);
  if (!boxes.length && !(block && onPlan)) return null;
  const name = (id: string) => sheets?.find((sh) => sh.id === id)?.name ?? '?';
  return (
    <div className="shown-on">
      <div className="panel-note">{block ? 'Also shown on' : 'Schematics'}</div>
      <div className="shown-on-links">
        {block && onPlan && (
          <button
            className="chip"
            title="Go to this device on its plan"
            onClick={() => focus(home.id, device.id, device.position)}
          >
            Plan {home.name}
          </button>
        )}
        {boxes.map((b) => (
          <button
            key={b.id}
            className="chip"
            title="Go to this box"
            onClick={() => focus(b.sheetId, b.id, b.position)}
          >
            {b.sheetId === block?.sheetId ? 'This page' : name(b.sheetId)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A box on a schematic page: remove it (head-end gear goes with its last box). */
function BlockActions({
  device,
  block,
  onRemove,
}: {
  device: Device;
  block: SchematicBlock;
  onRemove: () => void;
}) {
  const sheets = useProjectStore((s) => s.project?.sheets);
  const others = useProjectStore(
    (s) =>
      s.project?.schematicBlocks.filter((b) => b.deviceId === device.id && b.id !== block.id)
        .length ?? 0,
  );
  const gear = isSchematic(sheets?.find((sh) => sh.id === device.sheetId));
  const deletes = gear && others === 0;
  return (
    <div className="device-actions">
      <span className="panel-note">
        {deletes
          ? 'Head-end gear: deleting its box deletes it.'
          : gear
            ? 'Removes this box; the gear stays on its other pages.'
            : 'Removes this box; the device stays on its plan.'}
      </span>
      <button
        className="device-delete"
        onClick={onRemove}
        title={deletes ? 'Delete this gear' : 'Remove from this page'}
      >
        {deletes ? 'Delete' : 'Remove'}
      </button>
    </div>
  );
}

/** Turn "C – Ceiling" (a suggestion) or " c " (typed) into the stored code "C". */
function attrCode(v: string): string {
  return v
    .split(/\s+[–-]\s+/)[0]
    .trim()
    .toUpperCase()
    .slice(0, 8);
}

/**
 * The four ANSI/J-STD-710 letters drawn around the symbol. Suggestions come
 * from the standard; anything short can be typed (define it in the legend).
 */
function AttrFields({
  attrs,
  techOptions,
  onCommit,
}: {
  attrs: DeviceAttrs;
  techOptions: string[];
  onCommit: (patch: Partial<DeviceAttrs>) => void;
}) {
  const field = (key: keyof DeviceAttrs, label: string, list?: string, title?: string) => (
    <Field
      label={label}
      value={attrs[key]}
      list={list}
      placeholder="—"
      title={title}
      onCommit={(v) => onCommit({ [key]: attrCode(v) })}
    />
  );
  return (
    <fieldset className="attr-fields">
      <legend>Symbol letters (ANSI/J-STD-710)</legend>
      <div className="field-row">
        {field(
          'mount',
          'Mount (M)',
          'attr-mount-options',
          'Top-left: how it is mounted, e.g. C = ceiling, W = wall',
        )}
        {field(
          'tech',
          'Tech (T)',
          'attr-tech-options',
          'Top-right: what it is, e.g. S = subwoofer',
        )}
      </div>
      <div className="field-row">
        {field('ref', 'Schedule (X)', undefined, 'Bottom-left: reference to a legend or schedule')}
        {field(
          'tech2',
          'Tech 2 (T2)',
          'attr-tech-options',
          'Bottom-right: more detail, e.g. P = powered',
        )}
      </div>
      <datalist id="attr-mount-options">
        {MOUNT_OPTIONS.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
      <datalist id="attr-tech-options">
        {techOptions.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </fieldset>
  );
}
