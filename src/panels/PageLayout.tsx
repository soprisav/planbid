/**
 * A schematic page's layout settings: how big its boxes are drawn (per page,
 * saved with the project) and snap-to-grid (a browser preference).
 */

import { SCHEMATIC_SCALES, isSchematic, schematicScale } from '../model/schematic';
import { useActiveSheet } from '../store/selectors';
import { useProjectStore } from '../store/projectStore';
import { GridControls } from './SymbolPalette';
import { tidyUp } from '../tools/schematicTool';

export function PageLayout() {
  const sheet = useActiveSheet();
  const setScale = useProjectStore((s) => s.setSchematicScale);
  const boxes = useProjectStore(
    (s) => s.project?.schematicBlocks.filter((b) => b.sheetId === sheet?.id).length ?? 0,
  );
  if (!sheet || !isSchematic(sheet)) return null;
  return (
    <div className="page-layout">
      <label
        className="field field-inline"
        title="Makes every box, line and label on this page bigger or smaller"
      >
        Box size
        <select
          value={schematicScale(sheet)}
          onChange={(e) => setScale(sheet.id, Number(e.target.value))}
        >
          {SCHEMATIC_SCALES.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <GridControls />
      {boxes > 1 && (
        <button
          className="tidy-button"
          onClick={() => tidyUp(sheet.id, { page: true })}
          title="Lays the boxes out the way the signal flows, left to right; each room or rack frame moves as one piece (Cmd/Ctrl+Z undoes it)"
        >
          Tidy up page
        </button>
      )}
    </div>
  );
}
