/**
 * Draws the PDF sheet under the markup layer. See src/pdf/render.ts for the
 * base + detail strategy. Canvases are created outside React and slotted in.
 */

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { Size, View } from '../core/viewport';
import type { Sheet } from '../model/types';
import { getPage, isRenderCancelled } from '../pdf/pdfjs';
import { beginForeground } from '../pdf/queue';
import {
  releaseCanvas,
  renderBase,
  renderDetail,
  type BaseRender,
  type DetailRender,
} from '../pdf/render';
import { rasters } from './rasterRegistry';

/** Wait this long after the view stops changing before re-rendering sharp detail. */
const DETAIL_DELAY_MS = 150;

interface Props {
  sheet: Sheet;
  view: View;
  size: Size;
  onBusyChange?: (busy: boolean) => void;
}

export function PdfLayer({ sheet, view, size, onBusyChange }: Props) {
  const [page, setPage] = useState<PDFPageProxy | null>(null);
  const [base, setBase] = useState<BaseRender | null>(null);
  const [detail, setDetail] = useState<DetailRender | null>(null);

  // Load the page. (The viewer remounts this component for each sheet.)
  useEffect(() => {
    let alive = true;
    getPage(sheet.documentId, sheet.pageIndex).then((p) => alive && setPage(p));
    return () => {
      alive = false;
    };
  }, [sheet.documentId, sheet.pageIndex]);

  // Render the low-res base image once per page.
  useEffect(() => {
    if (!page) return;
    const done = beginForeground();
    onBusyChange?.(true);
    const handle = renderBase(page);
    handle.promise
      .then(setBase)
      .catch((e) => {
        if (!isRenderCancelled(e)) console.error('Sheet render failed', e);
      })
      .finally(() => {
        done();
        onBusyChange?.(false);
      });
    return () => handle.cancel();
  }, [page, onBusyChange]);

  // Re-render the visible area sharply once the view settles.
  const dpr = window.devicePixelRatio || 1;
  const needsDetail = !!base && view.zoom * dpr > base.scale * 1.1;
  useEffect(() => {
    if (!page || !needsDetail || size.width === 0) return;
    let handle: ReturnType<typeof renderDetail> | null = null;
    let done: (() => void) | null = null;
    const timer = window.setTimeout(() => {
      done = beginForeground();
      handle = renderDetail(page, view, size.width, size.height, dpr);
      handle.promise
        .then(setDetail)
        .catch((e) => {
          if (!isRenderCancelled(e)) console.error('Detail render failed', e);
        })
        .finally(() => done?.());
    }, DETAIL_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      handle?.cancel();
      done?.();
    };
  }, [page, needsDetail, view, size.width, size.height, dpr]);

  // Share the current images with the magnifier, and free canvas memory as soon
  // as a render is replaced.
  useEffect(() => {
    rasters.base = base;
    return () => {
      if (rasters.base === base) rasters.base = null;
      releaseCanvas(base?.canvas);
    };
  }, [base]);
  useEffect(() => {
    rasters.detail = needsDetail ? detail : null;
    rasters.dpr = dpr;
  }, [detail, needsDetail, dpr]);
  useEffect(
    () => () => {
      if (rasters.detail === detail) rasters.detail = null;
      releaseCanvas(detail?.canvas);
    },
    [detail],
  );

  const baseStyle: CSSProperties | undefined = base
    ? {
        width: base.canvas.width,
        height: base.canvas.height,
        transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom / base.scale})`,
      }
    : undefined;

  let detailStyle: CSSProperties | undefined;
  if (detail && needsDetail) {
    const k = view.zoom / detail.view.zoom;
    detailStyle = {
      width: detail.canvas.width / dpr,
      height: detail.canvas.height / dpr,
      transform: `translate(${view.x - k * detail.view.x}px, ${view.y - k * detail.view.y}px) scale(${k})`,
    };
  }

  return (
    <div className="pdf-layer">
      {base && <CanvasSlot canvas={base.canvas} style={baseStyle} />}
      {detail && detailStyle && <CanvasSlot canvas={detail.canvas} style={detailStyle} />}
    </div>
  );
}

/** Mounts a canvas created outside React inside a positioned wrapper. */
function CanvasSlot({ canvas, style }: { canvas: HTMLCanvasElement; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const host = ref.current;
    if (!host) return;
    host.appendChild(canvas);
    return () => {
      if (canvas.parentNode === host) host.removeChild(canvas);
    };
  }, [canvas]);
  return <div ref={ref} className="pdf-canvas" style={style} />;
}
