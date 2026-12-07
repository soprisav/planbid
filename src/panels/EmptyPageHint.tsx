/**
 * Over an empty schematic page: what to do first. Disappears with the first box.
 */

import { isSchematic } from '../model/schematic';
import { useActiveSheet } from '../store/selectors';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';

export function EmptyPageHint() {
  const sheet = useActiveSheet();
  const empty = useProjectStore(
    (s) => !!sheet && !s.project?.schematicBlocks.some((b) => b.sheetId === sheet.id),
  );
  const tool = useUiStore((s) => s.tool);
  // Clicks pass through the card, so it can stay while gear is picked; not while a batch is placed.
  const placing = useUiStore((s) => !!s.placingBatch);
  if (!sheet || !isSchematic(sheet) || !empty || placing) return null;
  const showDevices = () => {
    const ui = useUiStore.getState();
    ui.setTool('symbol');
    ui.setPanelCollapsed(false);
  };
  return (
    <div className="empty-page-hint">
      <div className="empty-page-title">An empty schematic page</div>
      <ol>
        <li>
          <strong>Head-end gear</strong>: pick a processor, receiver, switch… on the right, then
          click the page.
        </li>
        <li>
          <strong>Devices from your plans</strong>: tick them in the list (or a whole room) and
          place them together, in a room or rack frame if you like.
        </li>
        <li>
          Then <strong>Connect</strong> (W): click where the signal comes from, then where it goes.
        </li>
      </ol>
      {tool !== 'symbol' && (
        <button className="primary" onClick={showDevices}>
          Add devices
        </button>
      )}
    </div>
  );
}
