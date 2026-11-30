import { useEffect, useRef, useState } from 'react';
import type { Sheet } from '../model/types';
import { getPage, isRenderCancelled } from '../pdf/pdfjs';
import { enqueueBackground } from '../pdf/queue';
import { releaseCanvas, renderThumbnail } from '../pdf/render';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';

const NO_SHEETS: Sheet[] = [];
const THUMB_PX = 320; // rendered size; shown at ~160 CSS px for sharp retina thumbnails

export function SheetNavigator() {
  const sheets = useProjectStore((s) => s.project?.sheets ?? NO_SHEETS);
  const activeId = useUiStore((s) => s.activeSheetId);
  const setActive = useUiStore((s) => s.setActiveSheet);

  return (
    <nav className="sheet-nav" aria-label="Sheets">
      <div className="panel-title">Sheets ({sheets.length})</div>
      <ol>
        {sheets.map((sheet) => (
          <li key={sheet.id}>
            <button
              ref={sheet.id === activeId ? scrollIntoViewIfNeeded : undefined}
              className={`sheet-item ${sheet.id === activeId ? 'active' : ''}`}
              onClick={() => setActive(sheet.id)}
              aria-current={sheet.id === activeId}
            >
              <Thumbnail sheet={sheet} />
              <span className="sheet-name">{sheet.name}</span>
              {sheet.scale && <span className="sheet-scale">{sheet.scale.label}</span>}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Keep the active sheet visible when you page through sheets with the keyboard. */
function scrollIntoViewIfNeeded(el: HTMLElement | null) {
  el?.scrollIntoView({ block: 'nearest' });
}

/** Renders lazily: only once scrolled into view, one at a time, after the main sheet. */
function Thumbnail({ sheet }: { sheet: Sheet }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      rootMargin: '200px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || url) return;
    let wanted = true;
    let cancel: (() => void) | null = null;
    enqueueBackground(
      async () => {
        const page = await getPage(sheet.documentId, sheet.pageIndex);
        const handle = renderThumbnail(page, THUMB_PX);
        cancel = handle.cancel;
        const canvas = await handle.promise;
        // Keep a small image rather than a live canvas to save memory.
        const dataUrl = canvas.toDataURL('image/png');
        releaseCanvas(canvas);
        return dataUrl;
      },
      () => wanted,
    )
      .then((u) => wanted && u && setUrl(u))
      .catch((e) => {
        if (!isRenderCancelled(e)) console.error('Thumbnail failed', e);
      });
    return () => {
      wanted = false;
      cancel?.();
    };
  }, [visible, url, sheet.documentId, sheet.pageIndex]);

  const aspect = sheet.width / sheet.height;
  return (
    <div ref={ref} className="thumb" style={{ aspectRatio: String(aspect) }}>
      {url && <img src={url} alt="" draggable={false} />}
    </div>
  );
}
