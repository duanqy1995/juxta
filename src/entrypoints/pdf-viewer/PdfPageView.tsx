import { useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
import { getUiLocale, t } from '@/lib/i18n';
import {
  cropCanvasRegion,
  detectFigureCandidates,
  findNearestFigureCaption,
  type PdfFigureCandidate,
} from '@/lib/pdf/figure-crop';
import type { PdfRect } from '@/lib/pdf/layout';
import {
  PdfTranslatedBlock,
  type PageTranslationRecord,
  type PdfBlockTranslation,
  type PdfViewMode,
} from './PdfTranslatedBlock';

export type { PageTranslationRecord, PdfBlockTranslation, PdfViewMode };

export interface PdfFigureSnipPayload {
  pageNumber: number;
  previewDataUrl: string;
  rectPt: PdfRect;
  caption?: string;
}

/** Hard ceiling per backing canvas side (~64 MB RGBA max) to prevent giant MediaBox GPU/RAM crashes. */
const MAX_CANVAS_SIDE = 4096;

interface PdfPageViewProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  fontScale: number;
  viewMode: PdfViewMode;
  record: PageTranslationRecord | undefined;
  canTranslate: boolean;
  snipMode: boolean;
  forceRender?: boolean;
  onRendered?: (pageNumber: number) => void;
  onUnrendered?: (pageNumber: number) => void;
  onPageVisible: (pageNumber: number) => void;
  onRetranslatePage: (pageNumber: number) => void;
  onRetryItem: (pageNumber: number, item: PdfBlockTranslation) => void;
  onAnalyzeFigure: (payload: PdfFigureSnipPayload) => void;
  onRequestSnip: () => void;
}

function releaseCanvas(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  if (canvas.width !== 0 || canvas.height !== 0) {
    canvas.width = 0;
    canvas.height = 0;
  }
}

function getLocalKeptText(item: PdfBlockTranslation): string {
  const full = item.block.text;
  if (!item.carriedOut) return full;
  const trimmed = full.trim();
  if (trimmed.endsWith(item.carriedOut)) {
    return trimmed.slice(0, trimmed.length - item.carriedOut.length).trim();
  }
  return item.carriedIn ? full : item.sourceText;
}

export function PdfPageView({
  pdfDoc,
  pageNumber,
  scale,
  fontScale,
  viewMode,
  record,
  canTranslate,
  snipMode,
  forceRender = false,
  onRendered,
  onUnrendered,
  onPageVisible,
  onRetranslatePage,
  onRetryItem,
  onAnalyzeFigure,
  onRequestSnip,
}: PdfPageViewProps) {
  const isZh = getUiLocale() === 'zh-CN';
  const rowRef = useRef<HTMLDivElement | null>(null);
  const leftCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rightCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const isReflow = viewMode === 'reflow';
  const [nearViewport, setNearViewport] = useState(pageNumber <= 2);
  const shouldRender = nearViewport || forceRender;
  const onRenderedRef = useRef(onRendered);
  onRenderedRef.current = onRendered;
  const onUnrenderedRef = useRef(onUnrendered);
  onUnrenderedRef.current = onUnrendered;
  const [rendered, setRendered] = useState(false);
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  const [pageSize, setPageSize] = useState<{ width: number; height: number }>({
    width: Math.round(595 * scale),
    height: Math.round(842 * scale),
  });
  const [snipBox, setSnipBox] = useState<PdfRect | null>(null);
  const snipOverlayRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = rowRef.current;
    if (!el) return;

    const preloadObserver = new IntersectionObserver(
      (entries) => {
        const last = entries[entries.length - 1];
        if (!last) return;
        setNearViewport(last.isIntersecting);
      },
      { rootMargin: '900px 0px 900px 0px', threshold: 0.01 },
    );

    const activeObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            onPageVisible(pageNumber);
          }
        }
      },
      { rootMargin: '-15% 0px -45% 0px', threshold: 0.01 },
    );

    preloadObserver.observe(el);
    activeObserver.observe(el);

    return () => {
      preloadObserver.disconnect();
      activeObserver.disconnect();
    };
  }, [pageNumber, onPageVisible, isReflow]);

  useEffect(() => {
    return () => {
      releaseCanvas(leftCanvasRef.current);
      releaseCanvas(rightCanvasRef.current);
    };
  }, []);

  useEffect(() => {
    if (!shouldRender || viewMode === 'reflow') {
      releaseCanvas(leftCanvasRef.current);
      releaseCanvas(rightCanvasRef.current);
      setRendered(false);
      onUnrenderedRef.current?.(pageNumber);
      return;
    }
    let cancelled = false;
    let renderTask: RenderTask | null = null;
    let loadedPage: PDFPageProxy | null = null;

    (async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        loadedPage = page;
        if (cancelled) {
          try {
            page.cleanup();
          } catch {
            // ignore cleanup on destroyed document
          }
          return;
        }

        const viewport = page.getViewport({ scale });
        const cssW = Math.max(1, Math.floor(viewport.width));
        const cssH = Math.max(1, Math.floor(viewport.height));
        setPageSize({ width: cssW, height: cssH });

        const primaryCanvas =
          viewMode === 'dual' ? leftCanvasRef.current : rightCanvasRef.current;
        if (!primaryCanvas) return;

        const maxDprForBudget = MAX_CANVAS_SIDE / Math.max(cssW, cssH, 1);
        const dpr = Math.max(0.1, Math.min(window.devicePixelRatio || 1, 2, maxDprForBudget));
        primaryCanvas.width = Math.max(1, Math.min(MAX_CANVAS_SIDE, Math.floor(cssW * dpr)));
        primaryCanvas.height = Math.max(1, Math.min(MAX_CANVAS_SIDE, Math.floor(cssH * dpr)));
        primaryCanvas.style.width = `${cssW}px`;
        primaryCanvas.style.height = `${cssH}px`;

        const ctx = primaryCanvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        renderTask = page.render({
          canvas: primaryCanvas,
          canvasContext: ctx,
          viewport,
        });
        await renderTask.promise;
        renderTask = null;
        if (cancelled) return;

        if (viewMode === 'dual' && rightCanvasRef.current) {
          const rightCanvas = rightCanvasRef.current;
          rightCanvas.width = primaryCanvas.width;
          rightCanvas.height = primaryCanvas.height;
          rightCanvas.style.width = `${cssW}px`;
          rightCanvas.style.height = `${cssH}px`;
          const rCtx = rightCanvas.getContext('2d');
          if (rCtx) {
            rCtx.setTransform(1, 0, 0, 1, 0, 0);
            rCtx.drawImage(primaryCanvas, 0, 0);
          }
        }

        setRendered(true);
        onRenderedRef.current?.(pageNumber);
      } catch (err) {
        if ((err as { name?: string })?.name !== 'RenderingCancelledException') {
          // ignore transient render cancellation
        }
      }
    })();

    return () => {
      cancelled = true;
      const cleanupPage = () => {
        try {
          loadedPage?.cleanup();
        } catch {
          // ignore cleanup on destroyed document
        }
      };
      if (renderTask) {
        renderTask.cancel();
        void renderTask.promise.catch(() => {}).finally(cleanupPage);
      } else {
        cleanupPage();
      }
    };
  }, [pdfDoc, pageNumber, scale, shouldRender, viewMode]);

  const items = record?.items ?? [];
  const doneCount = items.filter((i) => i.status === 'done').length;

  const figureCandidates = useMemo<PdfFigureCandidate[]>(() => {
    if (items.length === 0 || scale <= 0) return [];
    return detectFigureCandidates(
      items.map((it) => it.block),
      pageSize.width / scale,
      pageSize.height / scale,
    );
  }, [items, pageSize.width, pageSize.height, scale]);

  const getPrimaryCanvas = () =>
    viewMode === 'dual' ? leftCanvasRef.current : rightCanvasRef.current;

  const handleQuickFigureClick = (candidate: PdfFigureCandidate) => {
    const canvas = getPrimaryCanvas();
    if (!canvas || !candidate.cropRect) {
      onRequestSnip();
      return;
    }
    const cssRect: PdfRect = {
      left: candidate.cropRect.left * scale,
      top: candidate.cropRect.top * scale,
      width: candidate.cropRect.width * scale,
      height: candidate.cropRect.height * scale,
    };
    const dataUrl = cropCanvasRegion(canvas, cssRect);
    if (!dataUrl) {
      onRequestSnip();
      return;
    }
    onAnalyzeFigure({
      pageNumber,
      previewDataUrl: dataUrl,
      rectPt: candidate.cropRect,
      caption: candidate.captionText,
    });
  };

  const handleSnipPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!snipMode || event.button !== 0 || !snipOverlayRef.current) return;
    event.preventDefault();
    event.stopPropagation();

    const bounds = snipOverlayRef.current.getBoundingClientRect();
    const clampX = (clientX: number) => Math.max(0, Math.min(bounds.width, clientX - bounds.left));
    const clampY = (clientY: number) => Math.max(0, Math.min(bounds.height, clientY - bounds.top));
    const startX = clampX(event.clientX);
    const startY = clampY(event.clientY);

    let currentRect: PdfRect = { left: startX, top: startY, width: 0, height: 0 };
    setSnipBox(currentRect);

    const onMove = (e: PointerEvent) => {
      const curX = clampX(e.clientX);
      const curY = clampY(e.clientY);
      currentRect = {
        left: Math.min(startX, curX),
        top: Math.min(startY, curY),
        width: Math.abs(curX - startX),
        height: Math.abs(curY - startY),
      };
      setSnipBox(currentRect);
    };

    const finish = () => {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', finish, true);
      window.removeEventListener('pointercancel', finish, true);
      const finalRect = currentRect;
      setSnipBox(null);

      if (finalRect.width < 24 || finalRect.height < 24) return;
      const canvas = getPrimaryCanvas();
      if (!canvas) return;
      const dataUrl = cropCanvasRegion(canvas, finalRect);
      if (!dataUrl) return;

      const rectPt: PdfRect = {
        left: finalRect.left / scale,
        top: finalRect.top / scale,
        width: finalRect.width / scale,
        height: finalRect.height / scale,
      };
      const caption = findNearestFigureCaption(
        items.map((it) => it.block),
        rectPt,
      );
      onAnalyzeFigure({
        pageNumber,
        previewDataUrl: dataUrl,
        rectPt,
        caption: caption || undefined,
      });
    };

    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', finish, true);
    window.addEventListener('pointercancel', finish, true);
  };

  const renderFigureOverlay = () => (
    <>
      {!snipMode && rendered && figureCandidates.length > 0 && (
        <div className="jx-pdf-no-print pointer-events-none absolute inset-0 z-30">
          {figureCandidates.map((cand) => {
            const topPx = Math.max(4, cand.captionRect.top * scale - 22);
            const leftPx = Math.max(
              4,
              Math.min(
                pageSize.width - 78,
                (cand.captionRect.left + cand.captionRect.width) * scale - 64,
              ),
            );
            return (
              <button
                key={cand.captionBlockIndex}
                type="button"
                data-figure-quick={cand.label}
                onClick={(e) => {
                  e.stopPropagation();
                  handleQuickFigureClick(cand);
                }}
                title={`${cand.label} · ${t('pdf.figureQuickTitle')}`}
                style={{ left: leftPx, top: topPx }}
                className="pointer-events-auto absolute inline-flex cursor-pointer items-center gap-1 rounded-full border border-blue-200/90 bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-blue-700 shadow-xs backdrop-blur-xs transition hover:border-blue-500 hover:bg-blue-600 hover:text-white"
              >
                <span>✦</span>
                <span>{t('pdf.figureQuickBtn')}</span>
              </button>
            );
          })}
        </div>
      )}

      {snipMode && rendered && (
        <div
          ref={snipOverlayRef}
          data-testid={`pdf-snip-overlay-${pageNumber}`}
          onPointerDown={handleSnipPointerDown}
          className="jx-pdf-no-print absolute inset-0 z-40 cursor-crosshair bg-blue-500/4 select-none"
        >
          {snipBox && snipBox.width > 2 && snipBox.height > 2 && (
            <div
              style={{
                left: snipBox.left,
                top: snipBox.top,
                width: snipBox.width,
                height: snipBox.height,
              }}
              className="pointer-events-none absolute rounded-xs border-2 border-dashed border-blue-600 bg-blue-500/12 shadow-sm"
            >
              <span className="absolute right-1 bottom-1 rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-medium text-white">
                {Math.round(snipBox.width)} × {Math.round(snipBox.height)}
              </span>
            </div>
          )}
        </div>
      )}
    </>
  );

  if (viewMode === 'reflow') {
    return (
      <article
        ref={rowRef}
        data-pdf-row={pageNumber}
        className="jx-pdf-reflow-row mx-auto mb-6 max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
      >
        <header className="mb-4 flex items-center justify-between border-b border-slate-100 pb-2.5">
          <span className="text-xs font-bold text-slate-700">
            {isZh ? `第 ${pageNumber} 页` : `Page ${pageNumber}`}
          </span>
          <div className="jx-pdf-no-print flex items-center gap-2 text-xs">
            {record?.status === 'translating' && (
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                {isZh
                  ? `翻译中 ${doneCount}/${items.length}`
                  : `Translating ${doneCount}/${items.length}`}
              </span>
            )}
            {record?.status === 'done' && (
              <span className="text-[11px] text-emerald-600">
                {isZh
                  ? `已译 ${doneCount}/${items.length} 段`
                  : `${doneCount}/${items.length} blocks`}
              </span>
            )}
            {canTranslate && (
              <button
                type="button"
                onClick={() => onRetranslatePage(pageNumber)}
                className="cursor-pointer rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"
              >
                {isZh ? '重翻此页' : 'Retranslate page'}
              </button>
            )}
          </div>
        </header>

        {!record && (
          <div className="py-8 text-center text-xs text-slate-400">
            {isZh ? '滚动到此页自动开始翻译…' : 'Scroll to this page to translate automatically…'}
          </div>
        )}
        {record?.status === 'empty' && (
          <div className="py-8 text-center text-xs text-slate-400">
            {isZh
              ? '本页未检测到可提取的正文段落（可能为纯图/扫描页）'
              : 'No extractable body text detected on this page (figure or scanned page)'}
          </div>
        )}

        <div className="flex flex-col gap-5">
          {items.map((item) => {
            const localKept = getLocalKeptText(item);
            return (
              <div key={item.id} className="leading-relaxed">
                <p
                  className={
                    item.block.isHeading
                      ? 'text-sm font-semibold text-slate-600'
                      : 'text-[13px] text-slate-500'
                  }
                >
                  {item.carriedIn && (
                    <span className="text-slate-400">
                      {isZh ? `（接上页）${item.carriedIn} ` : `(cont.) ${item.carriedIn} `}
                    </span>
                  )}
                  {localKept}
                  {item.carriedOut && (
                    <span className="text-slate-400">
                      {localKept ? ' ' : ''}
                      {item.carriedOut}
                      {isZh ? '（续下页）' : ' (→ next page)'}
                    </span>
                  )}
                </p>
                {item.carriedOut && !item.sourceText.trim() && (
                  <p className="mt-1.5 text-xs text-slate-400">
                    {isZh ? '本句跨页，译文见下页开头' : 'Continued at the top of the next page'}
                  </p>
                )}
                {item.status === 'pending' && (
                  <p className="mt-1.5 text-xs text-slate-400">
                    {isZh ? '等待翻译…' : 'Queued…'}
                  </p>
                )}
                {(item.status === 'streaming' || item.status === 'done') && (
                  <p
                    className={`mt-1.5 border-l-2 border-blue-500/70 pl-3 text-slate-900 ${
                      item.block.isHeading ? 'text-base font-bold' : 'text-[15px]'
                    }`}
                  >
                    {item.translated}
                  </p>
                )}
                {item.status === 'error' && (
                  <button
                    type="button"
                    onClick={() => onRetryItem(pageNumber, item)}
                    className="mt-1.5 cursor-pointer rounded bg-red-50 px-2.5 py-1 text-xs text-red-700 hover:bg-red-100"
                  >
                    {isZh
                      ? `翻译失败（点击重试）：${item.error}`
                      : `Failed (click to retry): ${item.error}`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </article>
    );
  }

  return (
    <section
      ref={rowRef}
      data-pdf-row={pageNumber}
      className="jx-pdf-page-row mb-7 flex flex-col items-center"
    >
      <div
        className="jx-pdf-no-print mb-2 flex w-full items-center justify-between px-1 text-[11px] text-slate-500"
        style={{
          maxWidth: viewMode === 'dual' ? pageSize.width * 2 + 16 : pageSize.width,
        }}
      >
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-700">
            {isZh ? `第 ${pageNumber} 页` : `Page ${pageNumber}`}
          </span>
          {record?.status === 'extracting' && (
            <span>{isZh ? '正在分析版面与公式区域…' : 'Analyzing layout & math regions…'}</span>
          )}
          {record?.status === 'translating' && (
            <span className="text-blue-600">
              {isZh
                ? `原位流式翻译中（${doneCount}/${items.length} 段）`
                : `Streaming in-place (${doneCount}/${items.length} blocks)`}
            </span>
          )}
          {record?.status === 'done' && items.length > 0 && (
            <span className="text-emerald-600">
              {isZh
                ? `已完成（${doneCount}/${items.length} 段，图表与公式已原样保留）`
                : `Translated (${doneCount}/${items.length} blocks · figures & math preserved)`}
            </span>
          )}
          {record?.status === 'empty' && (
            <span>
              {isZh ? '本页为图片/公式页，保持原版展示' : 'Figure/formula page · kept as original'}
            </span>
          )}
        </div>
        {canTranslate && (
          <button
            type="button"
            onClick={() => onRetranslatePage(pageNumber)}
            className="cursor-pointer rounded px-2 py-0.5 text-slate-500 hover:bg-white hover:text-blue-600"
          >
            {isZh ? `重翻第 ${pageNumber} 页` : `Retranslate p.${pageNumber}`}
          </button>
        )}
      </div>

      <div className="flex items-start justify-center gap-4">
        {viewMode === 'dual' && (
          <div
            className="jx-pdf-sheet relative shrink-0 overflow-hidden rounded-lg bg-white shadow-md ring-1 ring-slate-300/80"
            style={{ width: pageSize.width, height: pageSize.height }}
          >
            <canvas ref={leftCanvasRef} className="block" />
            {!rendered && (
              <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-400">
                {isZh ? `渲染第 ${pageNumber} 页原版…` : `Rendering page ${pageNumber}…`}
              </div>
            )}
            <div className="absolute inset-0">
              {items.map((item) => {
                const active = hoveredId === item.id;
                return (
                  <div
                    key={item.id}
                    onMouseEnter={() => setHoveredId(item.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    style={{
                      left: item.block.bbox.left * scale - 2,
                      top: item.block.bbox.top * scale - 2,
                      width: item.block.bbox.width * scale + 4,
                      height: item.block.bbox.height * scale + 4,
                    }}
                    className={`absolute rounded-xs transition ${
                      active ? 'bg-blue-500/12 ring-1.5 ring-blue-500/80' : 'hover:bg-blue-500/6'
                    }`}
                  />
                );
              })}
            </div>
            {renderFigureOverlay()}
          </div>
        )}

        <div
          className="jx-pdf-sheet relative shrink-0 overflow-visible rounded-lg bg-white shadow-md ring-1 ring-slate-300/80"
          style={{ width: pageSize.width, height: pageSize.height }}
        >
          <canvas ref={rightCanvasRef} className="block rounded-lg" />
          {!rendered && (
            <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-400">
              {isZh
                ? `渲染第 ${pageNumber} 页译文版…`
                : `Rendering translated page ${pageNumber}…`}
            </div>
          )}

          <div className="absolute inset-0">
            {items.map((item) => (
              <PdfTranslatedBlock
                key={item.id}
                item={item}
                scale={scale}
                fontScale={fontScale}
                highlighted={hoveredId === item.id}
                onHoverChange={setHoveredId}
                onRetry={(target) => onRetryItem(pageNumber, target)}
              />
            ))}
          </div>
          {viewMode === 'translated-only' && renderFigureOverlay()}
        </div>
      </div>
    </section>
  );
}
