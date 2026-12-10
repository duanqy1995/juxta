import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getUiLocale, t } from '@/lib/i18n';
import {
  clampPopoverPosition,
  clampResizedCard,
  type CardSize,
} from '@/lib/page/popover-layout';
import { ImageActionError, type StreamClient } from '@/lib/stream-client';
import { resolveVisionProfile } from '@/lib/translation/engine';
import { getGlossaryFingerprint } from '@/lib/translation/glossary';
import type { ImageActionMode, UserSettings } from '@/types';

export interface FigureAnalyzeTarget {
  /** Stable identifier for this cropped region (used for session caching across tab switches). */
  key: string;
  previewDataUrl: string;
  caption?: string;
  pageTitle?: string;
  fallbackText?: string;
  pageNumber: number;
}

interface CachedFigureResult {
  text: string;
  engineLabel: string;
  fallbackMode?: 'vector-text';
}

interface FigureExplainPanelProps {
  target: FigureAnalyzeTarget | null;
  settings: UserSettings;
  streamClient: StreamClient;
  onClose: () => void;
  onStartResnip: () => void;
}

const DEFAULT_WIDTH = 460;
const DEFAULT_MAX_HEIGHT = 600;

export function FigureExplainPanel({
  target,
  settings,
  streamClient,
  onClose,
  onStartResnip,
}: FigureExplainPanelProps) {
  const isZh = getUiLocale() === 'zh-CN';
  const [mode, setMode] = useState<ImageActionMode>('summary');
  const [status, setStatus] = useState<'idle' | 'streaming' | 'done' | 'error' | 'needVision'>('idle');
  const [resultText, setResultText] = useState('');
  const [errorText, setErrorText] = useState('');
  const [engineLabel, setEngineLabel] = useState('');
  const [fallbackMode, setFallbackMode] = useState<'vector-text' | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [previewExpanded, setPreviewExpanded] = useState(false);

  const [position, setPosition] = useState<{ left: number; top: number }>(() => ({
    left: Math.max(16, window.innerWidth - DEFAULT_WIDTH - 24),
    top: 72,
  }));
  const [cardSize, setCardSize] = useState<CardSize>({ width: DEFAULT_WIDTH });

  const cardRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const cacheRef = useRef<Map<string, CachedFigureResult>>(new Map());
  const copyTimerRef = useRef<number | null>(null);

  const visionScope = useMemo(() => {
    const resolved = resolveVisionProfile(settings);
    const gfp = getGlossaryFingerprint(settings.glossary);
    if (!resolved) return `none:${settings.targetLang}:${gfp}`;
    return `${resolved.profile.id}:${resolved.profile.model}:${resolved.isVision ? 'v' : 't'}:${settings.targetLang}:${gfp}`;
  }, [settings]);

  const runAnalysis = useCallback(
    (activeTarget: FigureAnalyzeTarget, activeMode: ImageActionMode, force = false) => {
      abortRef.current?.abort();
      abortRef.current = null;

      const cacheKey = `${activeTarget.key}::${activeMode}::${visionScope}`;
      if (!force) {
        const cached = cacheRef.current.get(cacheKey);
        if (cached) {
          setResultText(cached.text);
          setEngineLabel(cached.engineLabel);
          setFallbackMode(cached.fallbackMode);
          setErrorText('');
          setStatus('done');
          return;
        }
      }

      const resolved = resolveVisionProfile(settings);
      const previewLabel = resolved
        ? `${resolved.profile.name} · ${resolved.profile.model}`
        : '';

      setResultText('');
      setErrorText('');
      setFallbackMode(undefined);
      setEngineLabel(previewLabel);
      setStatus('streaming');

      const controller = new AbortController();
      abortRef.current = controller;
      let accumulated = '';

      streamClient
        .streamImageAction({
          mode: activeMode,
          imageDataUrl: activeTarget.previewDataUrl,
          fallbackText: activeTarget.fallbackText,
          caption: activeTarget.caption,
          pageTitle: activeTarget.pageTitle,
          targetLang: settings.targetLang,
          signal: controller.signal,
          onDelta(delta) {
            if (abortRef.current !== controller) return;
            accumulated += delta;
            setResultText(accumulated);
          },
        })
        .then((res) => {
          if (abortRef.current !== controller) return;
          abortRef.current = null;
          const finalLabel = res.engineLabel || previewLabel;
          setEngineLabel(finalLabel);
          setFallbackMode(res.fallbackMode);
          setStatus('done');
          if (accumulated.trim()) {
            cacheRef.current.set(cacheKey, {
              text: accumulated.trim(),
              engineLabel: finalLabel,
              fallbackMode: res.fallbackMode,
            });
          }
        })
        .catch((err) => {
          if (abortRef.current !== controller || controller.signal.aborted) return;
          abortRef.current = null;
          if (
            err instanceof ImageActionError &&
            (err.code === 'NO_VISION_LLM' || err.code === 'VISION_UNSUPPORTED')
          ) {
            setStatus('needVision');
            setErrorText(err.message);
            return;
          }
          setStatus('error');
          setErrorText(err instanceof Error ? err.message : t('error.page.generic'));
        });
    },
    [settings, streamClient, visionScope],
  );

  useEffect(() => {
    if (!target) {
      abortRef.current?.abort();
      abortRef.current = null;
      return;
    }
    setCopied(false);
    setPreviewExpanded(false);
    runAnalysis(target, mode, false);
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [target, mode, runAnalysis]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!target) return;
    const onResize = () => {
      const el = cardRef.current;
      const w = el?.offsetWidth || cardSize.width;
      const h = el?.offsetHeight || 360;
      setPosition((prev) =>
        clampPopoverPosition(prev.left, prev.top, w, h, {
          width: window.innerWidth,
          height: window.innerHeight,
        }),
      );
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, [target, cardSize.width]);

  if (!target) return null;

  const startDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if ((event.target as Element | null)?.closest('button, a')) return;
    event.preventDefault();

    const startX = event.clientX;
    const startY = event.clientY;
    const startPos = { ...position };
    const w = cardRef.current?.offsetWidth || cardSize.width;
    const h = cardRef.current?.offsetHeight || 360;

    const onMove = (e: PointerEvent) => {
      const next = clampPopoverPosition(
        startPos.left + (e.clientX - startX),
        startPos.top + (e.clientY - startY),
        w,
        h,
        { width: window.innerWidth, height: window.innerHeight },
      );
      setPosition({ left: Math.round(next.left), top: Math.round(next.top) });
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', cleanup, true);
      window.removeEventListener('pointercancel', cleanup, true);
    };
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', cleanup, true);
    window.addEventListener('pointercancel', cleanup, true);
  };

  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !cardRef.current) return;
    event.preventDefault();
    event.stopPropagation();

    const startX = event.clientX;
    const startY = event.clientY;
    const rect = cardRef.current.getBoundingClientRect();

    const onMove = (e: PointerEvent) => {
      const resized = clampResizedCard(
        rect.width,
        rect.height,
        e.clientX - startX,
        e.clientY - startY,
        rect.left,
        rect.top,
        { width: window.innerWidth, height: window.innerHeight },
      );
      setCardSize(resized);
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', cleanup, true);
      window.removeEventListener('pointercancel', cleanup, true);
    };
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', cleanup, true);
    window.addEventListener('pointercancel', cleanup, true);
  };

  const handleCopy = () => {
    if (!resultText.trim()) return;
    navigator.clipboard
      ?.writeText(resultText.trim())
      .then(() => {
        setCopied(true);
        if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {});
  };

  return (
    <aside
      ref={cardRef}
      data-testid="pdf-figure-panel"
      style={{
        left: position.left,
        top: position.top,
        width: Math.min(cardSize.width, window.innerWidth - 24),
        height: cardSize.height ? Math.min(cardSize.height, window.innerHeight - 24) : undefined,
        maxHeight: Math.min(cardSize.height ? window.innerHeight - 24 : DEFAULT_MAX_HEIGHT, window.innerHeight - 24),
      }}
      className="jx-pdf-no-print fixed z-50 flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white/98 text-slate-900 shadow-2xl ring-1 ring-slate-900/5 backdrop-blur-md"
    >
      <div
        onPointerDown={startDrag}
        className="flex shrink-0 cursor-grab items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2 select-none active:cursor-grabbing"
      >
        <div className="inline-flex rounded-lg bg-slate-200/80 p-0.5 text-xs">
          <button
            type="button"
            data-figure-tab="summary"
            onClick={() => setMode('summary')}
            className={`cursor-pointer rounded-md px-2.5 py-1 font-semibold transition ${
              mode === 'summary'
                ? 'bg-white text-blue-600 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('image.tabSummary')}
          </button>
          <button
            type="button"
            data-figure-tab="translate"
            onClick={() => setMode('translate')}
            className={`cursor-pointer rounded-md px-2.5 py-1 font-semibold transition ${
              mode === 'translate'
                ? 'bg-white text-blue-600 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('image.tabTranslate')}
          </button>
        </div>

        <div className="flex items-center gap-1">
          {resultText.trim() && (
            <button
              type="button"
              onClick={handleCopy}
              className="cursor-pointer rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
            >
              {copied ? t('common.copied') : t('common.copy')}
            </button>
          )}
          <button
            type="button"
            onClick={() => runAnalysis(target, mode, true)}
            title={t('image.regenerate')}
            className="cursor-pointer rounded-md px-1.5 py-1 text-xs text-slate-500 hover:bg-slate-200/70 hover:text-slate-900"
          >
            ↻
          </button>
          <button
            type="button"
            onClick={onStartResnip}
            title={t('pdf.snipButton')}
            className="cursor-pointer rounded-md px-1.5 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50"
          >
            {isZh ? '重框' : 'Snip'}
          </button>
          <button
            type="button"
            onClick={() => setPinned((p) => !p)}
            title={pinned ? t('selection.unpinTitle') : t('selection.pinTitle')}
            aria-pressed={pinned}
            className={`inline-flex cursor-pointer items-center justify-center rounded-md p-1 transition ${
              pinned
                ? 'bg-blue-100 text-blue-700'
                : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-900'
            }`}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 17v5" />
              <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
            </svg>
          </button>
          <button
            type="button"
            onClick={onClose}
            title={`${t('common.close')} (Esc)`}
            className="cursor-pointer rounded-md px-1.5 py-1 text-xs text-slate-500 hover:bg-slate-200/70 hover:text-slate-900"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Compact preview & caption header */}
      <div className="flex shrink-0 items-center gap-2.5 border-b border-dashed border-slate-200 bg-white px-3 py-2">
        <button
          type="button"
          onClick={() => setPreviewExpanded((v) => !v)}
          className="shrink-0 cursor-pointer overflow-hidden rounded-lg border border-slate-200 bg-slate-50 transition hover:border-blue-400"
          title={isZh ? '点击切换预览大小' : 'Toggle preview size'}
        >
          <img
            src={target.previewDataUrl}
            alt={target.caption || `Page ${target.pageNumber}`}
            className={`block object-contain transition-all ${
              previewExpanded ? 'max-h-48 max-w-full' : 'h-12 w-18'
            }`}
          />
        </button>
        {!previewExpanded && (
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-slate-500">
              {isZh ? `第 ${target.pageNumber} 页框选区域` : `Page ${target.pageNumber} figure`}
            </div>
            {target.caption && (
              <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-600">
                {target.caption}
              </p>
            )}
          </div>
        )}
      </div>

      {fallbackMode === 'vector-text' && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-200 bg-amber-50/90 px-3 py-1.5 text-[11px] text-amber-900">
          <span>{t('image.vectorFallbackBadge')}</span>
          <button
            type="button"
            onClick={() => chrome.runtime.openOptionsPage()}
            className="shrink-0 cursor-pointer font-semibold text-amber-800 underline hover:text-amber-950"
          >
            {t('common.settings')}
          </button>
        </div>
      )}

      {/* Main streaming body */}
      <div className="min-h-28 flex-1 overflow-y-auto px-3.5 py-3 text-[13px] leading-relaxed whitespace-pre-wrap break-words text-slate-900 select-text">
        {status === 'needVision' ? (
          <div className="flex flex-col gap-2.5 text-xs text-slate-600">
            <p className="leading-relaxed">{errorText || t('error.noVisionLlm')}</p>
            <button
              type="button"
              onClick={() => chrome.runtime.openOptionsPage()}
              className="self-start cursor-pointer rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              {t('image.openVisionSettings')}
            </button>
          </div>
        ) : status === 'error' ? (
          <div className="flex flex-col gap-2 text-xs text-red-600">
            <p>{errorText}</p>
            <button
              type="button"
              onClick={() => runAnalysis(target, mode, true)}
              className="self-start cursor-pointer rounded-lg border border-red-200 bg-red-50 px-3 py-1 text-xs font-semibold text-red-700 hover:bg-red-100"
            >
              {t('common.retry')}
            </button>
          </div>
        ) : status === 'streaming' && !resultText ? (
          <span className="text-xs text-slate-500">
            {mode === 'summary' ? t('image.loadingSummary') : t('image.loadingTranslate')}
          </span>
        ) : (
          <>
            {resultText}
            {status === 'streaming' && (
              <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse rounded-xs bg-blue-500 align-middle" />
            )}
          </>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-between border-t border-slate-100 bg-slate-50 px-3 py-1.5 pr-6 text-[11px] text-slate-400 select-none">
        <span className="truncate">{engineLabel || (isZh ? '视觉读图' : 'Vision')}</span>
        <span>{pinned ? (isZh ? '已固定' : 'Pinned') : 'Esc'}</span>
      </div>

      <div
        onPointerDown={startResize}
        onDoubleClick={() => setCardSize({ width: DEFAULT_WIDTH })}
        title={t('selection.resizeTitle')}
        className="absolute right-0 bottom-0 flex h-5 w-5 cursor-nwse-resize items-end justify-end p-1 text-slate-400 hover:text-blue-600"
      >
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
          <line x1="9" y1="3" x2="3" y2="9" />
          <line x1="9" y1="7" x2="7" y2="9" />
        </svg>
      </div>
    </aside>
  );
}
