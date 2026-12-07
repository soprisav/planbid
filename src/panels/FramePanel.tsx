/**
 * A selected room or rack frame: its name (renaming it renames that room or
 * rack on its devices), how many boxes it holds, and deleting it.
 */

import { frameMembers } from '../model/frames';
import { useProjectStore } from '../store/projectStore';
import { tidyUp } from '../tools/schematicTool';
import { useUiStore } from '../store/uiStore';
import { Field } from './Field';
import { useRevealDetails } from './useRevealDetails';

export function FramePanel() {
  const selectedId = useUiStore((s) => s.selectedId);
  const project = useProjectStore((s) => s.project);
  const rename = useProjectStore((s) => s.renameFrame);
  const removeItems = useProjectStore((s) => s.removeItems);
  const select = useUiStore((s) => s.select);
  const sectionRef = useRevealDetails<HTMLElement>();
  const frame = project?.schematicFrames.find((f) => f.id === selectedId);
  if (!project || !frame) return null;
  const n = frameMembers(frame, project.schematicBlocks, project.devices).length;
  const what = frame.kind === 'rack' ? 'rack' : 'room';
  return (
    <section ref={sectionRef} className="panel device-panel" key={frame.id}>
      <div className="panel-title">Selected {what} frame</div>
      <Field
        label={frame.kind === 'rack' ? 'Rack' : 'Room'}
        value={frame.name}
        title={`Renaming changes the ${what} on every device that has it`}
        onCommit={(v) => rename(frame.id, v)}
      />
      <p className="panel-note">
        {n === 0
          ? `Empty. Drag boxes inside to put them in this ${what}.`
          : `${n} box${n === 1 ? '' : 'es'} on this page ${n === 1 ? 'has' : 'have'} this ${what}.`}{' '}
        Drag the frame by its title to move it with its boxes; drop a box inside to add it.
      </p>
      <div className="device-actions">
        {n > 1 && (
          <button
            onClick={() => tidyUp(frame.sheetId, { frameId: frame.id })}
            title="Lays this frame's boxes out the way the signal flows, left to right"
          >
            Tidy up
          </button>
        )}
        <button
          className="device-delete"
          onClick={() => {
            removeItems([frame.id]);
            select(null);
          }}
          title={`Removes the frame only: the boxes stay, and keep their ${what}`}
        >
          Delete frame
        </button>
      </div>
    </section>
  );
}
