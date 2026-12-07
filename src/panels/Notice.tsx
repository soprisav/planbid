/**
 * A short message over the bottom of the drawing, e.g. "Deleted Schematic 2",
 * with Undo when the change can be undone. Fades after a few seconds.
 */

import { useEffect } from 'react';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';

const SHOW_MS = 7000;

export function Notice() {
  const notice = useUiStore((s) => s.notice);
  const show = useUiStore((s) => s.showNotice);
  const undo = useProjectStore((s) => s.undo);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => show(null), SHOW_MS);
    return () => clearTimeout(t);
  }, [notice, show]);
  if (!notice) return null;
  return (
    <div className="notice" role="status" key={notice.at}>
      <span>{notice.text}</span>
      {notice.undo && (
        <button
          className="notice-undo"
          onClick={() => {
            undo();
            show(null);
          }}
        >
          Undo
        </button>
      )}
      <button className="notice-close" aria-label="Close" onClick={() => show(null)}>
        <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
          <path
            d="M2 2l8 8M10 2l-8 8"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </div>
  );
}
