/** The keyboard shortcut cheat sheet: press ? or the ? button in the toolbar. */

import { CloseIcon } from './Icons';
import { useEffect } from 'react';
import { keyLabel, SHORTCUTS } from '../app/shortcuts';
import { useUiStore } from '../store/uiStore';

/** Groups in the left column; the rest go on the right. */
const HALF = Math.ceil(SHORTCUTS.length / 2);

export function ShortcutsDialog() {
  const open = useUiStore((s) => s.shortcutsOpen);
  const setOpen = useUiStore((s) => s.setShortcutsOpen);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const help = e.key === '?' || (e.key === '/' && e.shiftKey);
      if (e.key !== 'Escape' && !help) return;
      // Close only this window; don't let the key reach the app's shortcuts.
      e.stopImmediatePropagation();
      e.preventDefault();
      setOpen(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, setOpen]);

  if (!open) return null;
  return (
    <div
      className="takeoff-backdrop"
      onPointerDown={(e) => e.target === e.currentTarget && setOpen(false)}
    >
      <div className="shortcuts" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
        <header className="takeoff-header">
          <h2>Keyboard shortcuts</h2>
          <button
            className="icon-tool dialog-close"
            onClick={() => setOpen(false)}
            aria-label="Close"
            title="Close (Esc)"
          >
            <CloseIcon size={16} />
          </button>
        </header>
        <div className="shortcuts-grid">
          {/* Two columns, each one table, so every description in a column starts in line. */}
          {[SHORTCUTS.slice(0, HALF), SHORTCUTS.slice(HALF)].map((groups, c) => (
            <table key={c}>
              {groups.map((g) => (
                <tbody key={g.title}>
                  <tr>
                    <th colSpan={2} scope="colgroup">
                      {g.title}
                    </th>
                  </tr>
                  {g.items.map((s) => (
                    <tr key={g.title + s.does}>
                      <td className="shortcut-keys">
                        {s.keys.map((combo, i) => (
                          <span key={i}>
                            {i > 0 && <span className="muted"> or </span>}
                            {combo.map((k) => (
                              <kbd key={k}>{keyLabel(k)}</kbd>
                            ))}
                          </span>
                        ))}
                      </td>
                      <td>{s.does}</td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          ))}
        </div>
        <p className="panel-note">
          A drag pans with any tool except the pen (it draws); a click or tap that doesn’t move
          places a point. Pinch or scroll to zoom.
        </p>
      </div>
    </div>
  );
}
