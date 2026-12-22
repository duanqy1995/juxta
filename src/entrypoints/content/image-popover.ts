import imagePopoverStyles from '@/entrypoints/content/image-popover.css?inline';
import { UI_FONT_STACK, mountShadowHost } from '@/entrypoints/content/shadow-ui';
import { t } from '@/lib/i18n';
import { sendToBackground } from '@/lib/messaging';
import {
  extractImageCaption,
  findImageUnderPointer,
  getImageTargetCacheKey,
  tryCaptureImageDataUrl,
  tryCaptureSvgDataUrl,
  tryFetchImageDataUrlInPage,
  type ExplainableImageTarget,
} from '@/lib/page/image-target';
import {
  clampPopoverPosition,
  clampResizedCard,
  computeCardPlacement,
  type CardSize,
  type PlacementSide,
  type SelectionRect,
} from '@/lib/page/popover-layout';
import { ImageActionError, createStreamClient } from '@/lib/stream-client';
import { resolveVisionProfile } from '@/lib/translation/engine';
import { getGlossaryFingerprint } from '@/lib/translation/glossary';
import type { ImageActionMode, UserSettings } from '@/types';

const IMAGE_HOST_ID = 'juxta-image-explain-root';
const SVG_NS = 'http://www.w3.org/2000/svg';
const DEFAULT_CARD_WIDTH = 460;

interface ImageSnapshot {
  key: string;
  previewSrc: string;
  imageDataUrl?: string;
  imageUrl?: string;
  targetEl?: ExplainableImageTarget;
  visibleCaptureAttempted?: boolean;
  caption: string;
  pageTitle: string;
  rect: SelectionRect;
}

interface CachedImageResult {
  text: string;
  engineLabel: string;
}

function createPinIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', '13');
  svg.setAttribute('height', '13');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const p1 = document.createElementNS(SVG_NS, 'path');
  p1.setAttribute('d', 'M12 17v5');
  const p2 = document.createElementNS(SVG_NS, 'path');
  p2.setAttribute(
    'd',
    'M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z',
  );
  svg.append(p1, p2);
  return svg;
}

function createResizeGripIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', '10');
  svg.setAttribute('height', '10');
  svg.setAttribute('viewBox', '0 0 10 10');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.4');
  svg.setAttribute('stroke-linecap', 'round');
  const l1 = document.createElementNS(SVG_NS, 'line');
  l1.setAttribute('x1', '9');
  l1.setAttribute('y1', '3');
  l1.setAttribute('x2', '3');
  l1.setAttribute('y2', '9');
  const l2 = document.createElementNS(SVG_NS, 'line');
  l2.setAttribute('x1', '9');
  l2.setAttribute('y1', '7');
  l2.setAttribute('x2', '7');
  l2.setAttribute('y2', '9');
  svg.append(l1, l2);
  return svg;
}

export interface ImagePopoverController {
  updateSettings(settings: UserSettings): void;
  destroy(): void;
}

export function createImagePopoverController(
  initialSettings: UserSettings,
): ImagePopoverController {
  let settings = initialSettings;
  let host: HTMLDivElement | null = null;
  let badgeBtn: HTMLButtonElement | null = null;
  let cardAnchor: HTMLDivElement | null = null;
  let cardEl: HTMLDivElement | null = null;
  let tabSummaryBtn: HTMLButtonElement | null = null;
  let tabTranslateBtn: HTMLButtonElement | null = null;
  let copyBtn: HTMLButtonElement | null = null;
  let pinBtn: HTMLButtonElement | null = null;
  let thumbEl: HTMLImageElement | null = null;
  let captionEl: HTMLDivElement | null = null;
  let bodyEl: HTMLDivElement | null = null;
  let footerModelEl: HTMLSpanElement | null = null;

  const streamClient = createStreamClient();
  const cache = new Map<string, CachedImageResult>();

  let hoveredTarget: ExplainableImageTarget | null = null;
  let badgeHideTimer: number | null = null;
  let hoverRaf: number | null = null;
  let pendingPointer: { target: EventTarget | null; x: number; y: number } | null = null;
  let activeAbort: AbortController | null = null;
  let inPageFetchPending: Promise<string | null> | null = null;
  let copyTimer: number | null = null;
  let repositionRaf: number | null = null;
  let activePointerCleanup: (() => void) | null = null;

  let cardOpen = false;
  let currentSnapshot: ImageSnapshot | null = null;
  let currentMode: ImageActionMode = 'summary';
  let status: 'idle' | 'streaming' | 'done' | 'error' | 'needVision' = 'idle';
  let resultText = '';
  let errorText = '';
  let engineLabel = '';
  let copied = false;
  let pinned = false;
  let previewExpanded = false;
  let userMoved = false;
  let userCardSize: CardSize | null = null;
  let lockedPlacementSide: PlacementSide | undefined;

  const getViewport = () => ({ width: window.innerWidth, height: window.innerHeight });

  const getVisionScopeKey = (): string => {
    const resolved = resolveVisionProfile(settings);
    const gfp = getGlossaryFingerprint(settings.glossary);
    if (!resolved) return `none:${settings.targetLang}:${gfp}`;
    return `${resolved.profile.id}:${resolved.profile.model}:${resolved.isVision ? 'v' : 't'}:${settings.targetLang}:${gfp}`;
  };

  const cancelActiveRequest = () => {
    activeAbort?.abort();
    activeAbort = null;
  };

  const stopPointerInteraction = () => {
    activePointerCleanup?.();
    activePointerCleanup = null;
  };

  const hideBadge = () => {
    if (badgeHideTimer !== null) {
      window.clearTimeout(badgeHideTimer);
      badgeHideTimer = null;
    }
    hoveredTarget = null;
    badgeBtn?.classList.remove('visible');
  };

  const scheduleHideBadge = () => {
    if (badgeHideTimer !== null) window.clearTimeout(badgeHideTimer);
    badgeHideTimer = window.setTimeout(() => {
      badgeHideTimer = null;
      hideBadge();
    }, 280);
  };

  const positionBadgeOnImage = (target: ExplainableImageTarget) => {
    if (!badgeBtn) return;
    const rect = target.getBoundingClientRect();
    const viewport = getViewport();
    if (
      rect.bottom < 0 ||
      rect.top > viewport.height ||
      rect.right < 0 ||
      rect.left > viewport.width
    ) {
      hideBadge();
      return;
    }
    const badgeW = 68;
    const badgeH = 28;
    const rawLeft = Math.min(rect.right, viewport.width) - badgeW - 10;
    const rawTop = Math.max(rect.top, 0) + 10;
    const clamped = clampPopoverPosition(rawLeft, rawTop, badgeW, badgeH, viewport, 8);
    badgeBtn.style.left = `${Math.round(clamped.left)}px`;
    badgeBtn.style.top = `${Math.round(clamped.top)}px`;
    badgeBtn.classList.add('visible');
  };

  const applyCardMetrics = () => {
    if (!cardEl) return;
    const viewport = getViewport();
    const maxW = Math.max(260, viewport.width - 24);
    const maxH = Math.max(200, viewport.height - 24);
    const width = Math.round(Math.min(userCardSize?.width ?? DEFAULT_CARD_WIDTH, maxW));
    cardEl.style.width = `${width}px`;
    if (userCardSize?.height !== undefined) {
      cardEl.style.height = `${Math.round(Math.min(userCardSize.height, maxH))}px`;
      cardEl.style.maxHeight = `${maxH}px`;
    } else {
      cardEl.style.removeProperty('height');
      cardEl.style.maxHeight = `${Math.round(Math.min(viewport.height * 0.74, 620, maxH))}px`;
    }
  };

  const positionCardNow = () => {
    if (!cardAnchor || !cardEl || !currentSnapshot || !cardOpen) return;
    const viewport = getViewport();
    const width = cardEl.offsetWidth || parseInt(cardEl.style.width, 10) || DEFAULT_CARD_WIDTH;
    const height = cardEl.offsetHeight || 300;

    if (userMoved || pinned) {
      const curLeft = parseFloat(cardAnchor.style.left) || 12;
      const curTop = parseFloat(cardAnchor.style.top) || 12;
      const clamped = clampPopoverPosition(curLeft, curTop, width, height, viewport);
      cardAnchor.style.left = `${Math.round(clamped.left)}px`;
      cardAnchor.style.top = `${Math.round(clamped.top)}px`;
      return;
    }

    const placed = computeCardPlacement(
      currentSnapshot.rect,
      width,
      height,
      viewport,
      lockedPlacementSide,
    );
    lockedPlacementSide = placed.side;
    cardAnchor.style.left = `${placed.left}px`;
    cardAnchor.style.top = `${placed.top}px`;
  };

  const scheduleLayoutSync = () => {
    if (repositionRaf !== null) window.cancelAnimationFrame(repositionRaf);
    repositionRaf = window.requestAnimationFrame(() => {
      repositionRaf = null;
      positionCardNow();
    });
  };

  const startDrag = (event: PointerEvent) => {
    if (event.button !== 0 || !cardAnchor || !cardEl) return;
    if ((event.target as Element | null)?.closest('button, a')) return;
    event.preventDefault();
    stopPointerInteraction();

    const startX = event.clientX;
    const startY = event.clientY;
    const startRect = cardAnchor.getBoundingClientRect();
    const w = cardEl.offsetWidth || startRect.width;
    const h = cardEl.offsetHeight || startRect.height;

    cardEl.classList.add('dragging');
    const onMove = (e: PointerEvent) => {
      if (!cardAnchor) return;
      const next = clampPopoverPosition(
        startRect.left + (e.clientX - startX),
        startRect.top + (e.clientY - startY),
        w,
        h,
        getViewport(),
      );
      userMoved = true;
      cardAnchor.style.left = `${Math.round(next.left)}px`;
      cardAnchor.style.top = `${Math.round(next.top)}px`;
    };
    const cleanup = () => {
      cardEl?.classList.remove('dragging');
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', cleanup, true);
      window.removeEventListener('pointercancel', cleanup, true);
      activePointerCleanup = null;
    };
    activePointerCleanup = cleanup;
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', cleanup, true);
    window.addEventListener('pointercancel', cleanup, true);
  };

  const startResize = (event: PointerEvent) => {
    if (event.button !== 0 || !cardAnchor || !cardEl) return;
    event.preventDefault();
    event.stopPropagation();
    stopPointerInteraction();

    const startX = event.clientX;
    const startY = event.clientY;
    const rect = cardEl.getBoundingClientRect();

    cardEl.classList.add('resizing');
    const onMove = (e: PointerEvent) => {
      if (!cardEl) return;
      const resized = clampResizedCard(
        rect.width,
        rect.height,
        e.clientX - startX,
        e.clientY - startY,
        rect.left,
        rect.top,
        getViewport(),
      );
      userCardSize = resized;
      userMoved = true;
      cardEl.style.width = `${resized.width}px`;
      cardEl.style.height = `${resized.height}px`;
      cardEl.style.maxHeight = `${window.innerHeight - 24}px`;
    };
    const cleanup = () => {
      cardEl?.classList.remove('resizing');
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', cleanup, true);
      window.removeEventListener('pointercancel', cleanup, true);
      activePointerCleanup = null;
    };
    activePointerCleanup = cleanup;
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', cleanup, true);
    window.addEventListener('pointercancel', cleanup, true);
  };

  const renderCardContent = () => {
    if (
      !tabSummaryBtn ||
      !tabTranslateBtn ||
      !copyBtn ||
      !pinBtn ||
      !thumbEl ||
      !captionEl ||
      !bodyEl ||
      !footerModelEl
    ) {
      return;
    }

    tabSummaryBtn.classList.toggle('active', currentMode === 'summary');
    tabTranslateBtn.classList.toggle('active', currentMode === 'translate');
    pinBtn.classList.toggle('active', pinned);
    pinBtn.title = pinned ? t('selection.unpinTitle') : t('selection.pinTitle');
    pinBtn.setAttribute('aria-pressed', pinned ? 'true' : 'false');
    copyBtn.textContent = copied ? t('common.copied') : t('common.copy');
    copyBtn.style.visibility = resultText.trim() ? 'visible' : 'hidden';

    if (currentSnapshot) {
      if (currentSnapshot.previewSrc) {
        thumbEl.src = currentSnapshot.previewSrc;
        thumbEl.style.display = '';
      } else {
        thumbEl.removeAttribute('src');
        thumbEl.style.display = 'none';
      }
      thumbEl.classList.toggle('expanded', previewExpanded);
      captionEl.textContent = currentSnapshot.caption || currentSnapshot.pageTitle || '';
      captionEl.style.display = previewExpanded ? 'none' : '';
    }

    footerModelEl.textContent = status === 'needVision' ? '' : engineLabel;

    bodyEl.classList.remove('jx-img-cursor');
    bodyEl.replaceChildren();

    if (status === 'needVision') {
      const wrap = document.createElement('div');
      wrap.className = 'jx-img-need-vision';
      const msg = document.createElement('span');
      msg.textContent = errorText || t('error.noVisionLlm');
      const setup = document.createElement('button');
      setup.type = 'button';
      setup.className = 'jx-img-setup';
      setup.textContent = t('image.openVisionSettings');
      setup.addEventListener('click', () => {
        sendToBackground({ type: 'OPEN_OPTIONS' }).catch(() => {});
        closeCard();
      });
      wrap.append(msg, setup);
      bodyEl.appendChild(wrap);
      scheduleLayoutSync();
      return;
    }

    if (status === 'error') {
      const errWrap = document.createElement('div');
      errWrap.className = 'jx-img-error';
      const msg = document.createElement('span');
      msg.textContent = errorText;
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'jx-img-retry';
      retry.textContent = t('common.retry');
      retry.addEventListener('click', () => runAnalysis(currentMode, true));
      errWrap.append(msg, retry);
      bodyEl.appendChild(errWrap);
      scheduleLayoutSync();
      return;
    }

    if (status === 'streaming' && !resultText) {
      const loading = document.createElement('span');
      loading.className = 'jx-img-loading';
      loading.textContent =
        currentMode === 'summary' ? t('image.loadingSummary') : t('image.loadingTranslate');
      bodyEl.appendChild(loading);
      scheduleLayoutSync();
      return;
    }

    bodyEl.textContent = resultText;
    if (status === 'streaming') {
      bodyEl.classList.add('jx-img-cursor');
    }
    scheduleLayoutSync();
  };

  const runAnalysis = (mode: ImageActionMode, force = false, preservePosition = false) => {
    if (!currentSnapshot) return;
    const snap = currentSnapshot;
    ensureMounted();
    if (!cardAnchor || !cardEl) return;

    const wasOpen = cardOpen;
    cancelActiveRequest();
    currentMode = mode;
    cardOpen = true;
    copied = false;
    if (!preservePosition && !wasOpen) {
      previewExpanded = false;
      userMoved = false;
      lockedPlacementSide = undefined;
    }

    cardAnchor.classList.add('visible');
    applyCardMetrics();
    positionCardNow();

    const cacheKey = `${snap.key}::${mode}::${getVisionScopeKey()}`;
    if (!force && cache.has(cacheKey)) {
      const cached = cache.get(cacheKey)!;
      resultText = cached.text;
      engineLabel = cached.engineLabel;
      errorText = '';
      status = 'done';
      renderCardContent();
      return;
    }

    const resolved = resolveVisionProfile(settings);
    if (!resolved || !resolved.isVision) {
      resultText = '';
      engineLabel = '';
      errorText = t('error.noVisionLlm');
      status = 'needVision';
      renderCardContent();
      return;
    }

    engineLabel = `${resolved.profile.name} · ${resolved.profile.model}`;
    resultText = '';
    errorText = '';
    status = 'streaming';
    renderCardContent();

    const abortController = new AbortController();
    activeAbort = abortController;

    const launchStream = async () => {
      // L1/L2 capture for non-URL targets (inline `<svg>` or hybrid HTML+SVG `<figure>`) and tainted `<img>`
      if (!snap.imageDataUrl && inPageFetchPending) {
        const fetched = await inPageFetchPending;
        if (activeAbort !== abortController || abortController.signal.aborted) return;
        if (fetched) {
          snap.imageDataUrl = fetched;
          snap.previewSrc = fetched;
          snap.imageUrl = undefined;
          renderCardContent();
        }
      }

      if (!snap.imageDataUrl && !snap.imageUrl && snap.targetEl?.isConnected && !snap.visibleCaptureAttempted) {
        snap.visibleCaptureAttempted = true;
        const cap = await captureVisibleImageFallback(snap.targetEl);
        if (activeAbort !== abortController || abortController.signal.aborted) return;
        if (cap.dataUrl) {
          snap.imageDataUrl = cap.dataUrl;
          snap.previewSrc = cap.dataUrl;
          renderCardContent();
        } else if (cap.needsActiveTab && cap.error) {
          // Allow retrying after the user clicks the toolbar icon once to grant activeTab!
          snap.visibleCaptureAttempted = false;
          throw new Error(cap.error);
        } else {
          throw new Error(cap.error || t('error.image.invalid'));
        }
      }

      const res = await streamClient.streamImageAction({
        mode,
        imageDataUrl: snap.imageDataUrl,
        imageUrl: snap.imageUrl,
        caption: snap.caption || undefined,
        pageTitle: snap.pageTitle || undefined,
        targetLang: settings.targetLang,
        signal: abortController.signal,
        onDelta(delta) {
          if (activeAbort !== abortController) return;
          resultText += delta;
          status = 'streaming';
          renderCardContent();
        },
      });
      if (activeAbort !== abortController || abortController.signal.aborted) return;
      activeAbort = null;
      engineLabel = res.engineLabel || engineLabel;
      status = 'done';
      if (resultText.trim()) {
        cache.set(cacheKey, { text: resultText.trim(), engineLabel });
      }
      renderCardContent();
    };

    launchStream()
      .catch(async (err) => {
        if (activeAbort !== abortController || abortController.signal.aborted) return;
        activeAbort = null;
        if (
          err instanceof ImageActionError &&
          err.code === 'IMAGE_NEEDS_VISIBLE_CAPTURE' &&
          !snap.imageDataUrl &&
          !snap.visibleCaptureAttempted &&
          snap.targetEl?.isConnected
        ) {
          snap.visibleCaptureAttempted = true;
          const cap = await captureVisibleImageFallback(snap.targetEl);
          if (currentSnapshot !== snap || !cardOpen) return;
          if (cap.dataUrl) {
            snap.imageDataUrl = cap.dataUrl;
            snap.previewSrc = cap.dataUrl;
            snap.imageUrl = undefined;
            runAnalysis(mode, force, true);
            return;
          }
          if (cap.needsActiveTab && cap.error) {
            // Allow retrying after the user clicks the toolbar icon once to grant activeTab!
            snap.visibleCaptureAttempted = false;
            status = 'error';
            errorText = cap.error;
            renderCardContent();
            return;
          }
        }
        if (
          err instanceof ImageActionError &&
          (err.code === 'NO_VISION_LLM' || err.code === 'VISION_UNSUPPORTED')
        ) {
          status = 'needVision';
          errorText = err.message;
          renderCardContent();
          return;
        }
        status = 'error';
        errorText = err instanceof Error ? err.message : t('error.page.generic');
        renderCardContent();
      });
  };

  const captureVisibleImageFallback = async (
    target: ExplainableImageTarget,
  ): Promise<{ dataUrl?: string; error?: string; needsActiveTab?: boolean }> => {
    const raw = target.getBoundingClientRect();
    const left = Math.max(0, raw.left);
    const top = Math.max(0, raw.top);
    const right = Math.min(window.innerWidth, raw.right);
    const bottom = Math.min(window.innerHeight, raw.bottom);
    const width = right - left;
    const height = bottom - top;
    if (width < 32 || height < 32) return {};

    if (cardAnchor) cardAnchor.style.visibility = 'hidden';
    if (badgeBtn) badgeBtn.style.visibility = 'hidden';
    try {
      await new Promise<void>((resolve) =>
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve())),
      );
      const res = await sendToBackground({
        type: 'CAPTURE_VISIBLE_IMAGE_RECT',
        rect: {
          left,
          top,
          width,
          height,
          dpr: window.devicePixelRatio || 1,
        },
      });
      if (res?.ok) return { dataUrl: res.dataUrl };
      return { error: res?.error, needsActiveTab: res?.needsActiveTab };
    } catch {
      return {};
    } finally {
      if (cardAnchor) cardAnchor.style.visibility = '';
      if (badgeBtn) badgeBtn.style.visibility = '';
    }
  };

  const closeCard = () => {
    cancelActiveRequest();
    stopPointerInteraction();
    if (repositionRaf !== null) {
      window.cancelAnimationFrame(repositionRaf);
      repositionRaf = null;
    }
    cardOpen = false;
    pinned = false;
    previewExpanded = false;
    userMoved = false;
    lockedPlacementSide = undefined;
    currentSnapshot = null;
    cardAnchor?.classList.remove('visible');
  };

  const triggerOnImage = (target: ExplainableImageTarget) => {
    const rawRect = target.getBoundingClientRect();
    const rect: SelectionRect = {
      left: rawRect.left,
      top: rawRect.top,
      right: rawRect.right,
      bottom: rawRect.bottom,
      width: rawRect.width,
      height: rawRect.height,
    };
    const isImg = target instanceof HTMLImageElement;
    const isSvg = target instanceof SVGSVGElement;
    const src = isImg ? (target.currentSrc || target.src || '').trim() : '';
    const capturedDataUrl = isImg ? tryCaptureImageDataUrl(target) : null;
    inPageFetchPending = isImg
      ? capturedDataUrl || !src
        ? null
        : tryFetchImageDataUrlInPage(src)
      : isSvg
        ? tryCaptureSvgDataUrl(target)
        : null;
    const caption = extractImageCaption(target);
    const key = getImageTargetCacheKey(target, rect);

    currentSnapshot = {
      key,
      previewSrc: capturedDataUrl || src,
      imageDataUrl: capturedDataUrl || undefined,
      imageUrl: isImg && !capturedDataUrl ? src : undefined,
      targetEl: target,
      caption,
      pageTitle: document.title || '',
      rect,
    };

    hideBadge();
    runAnalysis(pinned && cardOpen ? currentMode : 'summary', false, pinned && cardOpen);
  };

  const ensureMounted = () => {
    if (host && host.isConnected) return;
    if (!document.body) return;

    const mounted = mountShadowHost({
      id: IMAGE_HOST_ID,
      cssText: `position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;font-family:${UI_FONT_STACK};`,
      styles: imagePopoverStyles,
      mode: 'closed',
    });
    host = mounted.host;

    badgeBtn = document.createElement('button');
    badgeBtn.type = 'button';
    badgeBtn.className = 'jx-img-badge';
    badgeBtn.title = t('image.badgeTitle');
    const spark = document.createElement('span');
    spark.className = 'jx-img-badge-spark';
    spark.textContent = '✦';
    const badgeLabel = document.createElement('span');
    badgeLabel.textContent = t('image.badgeLabel');
    badgeBtn.append(spark, badgeLabel);

    badgeBtn.addEventListener('pointerenter', () => {
      if (badgeHideTimer !== null) {
        window.clearTimeout(badgeHideTimer);
        badgeHideTimer = null;
      }
    });
    badgeBtn.addEventListener('pointerleave', () => {
      scheduleHideBadge();
    });
    badgeBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    badgeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (hoveredTarget) triggerOnImage(hoveredTarget);
    });

    cardAnchor = document.createElement('div');
    cardAnchor.className = 'jx-img-anchor';

    cardEl = document.createElement('div');
    cardEl.className = 'jx-img-card';

    const header = document.createElement('div');
    header.className = 'jx-img-header';
    header.addEventListener('pointerdown', startDrag);

    const tabs = document.createElement('div');
    tabs.className = 'jx-img-tabs';

    tabSummaryBtn = document.createElement('button');
    tabSummaryBtn.type = 'button';
    tabSummaryBtn.className = 'jx-img-tab';
    tabSummaryBtn.textContent = t('image.tabSummary');
    tabSummaryBtn.addEventListener('click', () => runAnalysis('summary', false, true));

    tabTranslateBtn = document.createElement('button');
    tabTranslateBtn.type = 'button';
    tabTranslateBtn.className = 'jx-img-tab';
    tabTranslateBtn.textContent = t('image.tabTranslate');
    tabTranslateBtn.addEventListener('click', () => runAnalysis('translate', false, true));

    tabs.append(tabSummaryBtn, tabTranslateBtn);

    const actions = document.createElement('div');
    actions.className = 'jx-img-actions';

    copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'jx-img-icon-btn';
    copyBtn.textContent = t('common.copy');
    copyBtn.addEventListener('click', () => {
      if (!resultText.trim()) return;
      navigator.clipboard
        ?.writeText(resultText.trim())
        .then(() => {
          copied = true;
          renderCardContent();
          if (copyTimer !== null) window.clearTimeout(copyTimer);
          copyTimer = window.setTimeout(() => {
            copied = false;
            renderCardContent();
          }, 1500);
        })
        .catch(() => {});
    });

    const regenBtn = document.createElement('button');
    regenBtn.type = 'button';
    regenBtn.className = 'jx-img-icon-btn';
    regenBtn.textContent = '↻';
    regenBtn.title = t('image.regenerate');
    regenBtn.addEventListener('click', () => runAnalysis(currentMode, true, true));

    pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'jx-img-icon-btn jx-img-pin-btn';
    pinBtn.title = t('selection.pinTitle');
    pinBtn.setAttribute('aria-pressed', 'false');
    pinBtn.appendChild(createPinIcon());
    pinBtn.addEventListener('click', () => {
      pinned = !pinned;
      renderCardContent();
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'jx-img-icon-btn';
    closeBtn.textContent = '✕';
    closeBtn.title = `${t('common.close')} (Esc)`;
    closeBtn.addEventListener('click', () => closeCard());

    actions.append(copyBtn, regenBtn, pinBtn, closeBtn);
    header.append(tabs, actions);

    const preview = document.createElement('div');
    preview.className = 'jx-img-preview';

    const thumbBtn = document.createElement('button');
    thumbBtn.type = 'button';
    thumbBtn.className = 'jx-img-thumb-btn';
    thumbEl = document.createElement('img');
    thumbEl.className = 'jx-img-thumb';
    thumbEl.alt = '';
    thumbBtn.appendChild(thumbEl);
    thumbBtn.addEventListener('click', () => {
      previewExpanded = !previewExpanded;
      renderCardContent();
    });

    captionEl = document.createElement('div');
    captionEl.className = 'jx-img-caption';
    preview.append(thumbBtn, captionEl);

    bodyEl = document.createElement('div');
    bodyEl.className = 'jx-img-body';

    const footer = document.createElement('div');
    footer.className = 'jx-img-footer';
    footerModelEl = document.createElement('span');
    const escHint = document.createElement('span');
    escHint.textContent = 'Esc';
    footer.append(footerModelEl, escHint);

    const resizeHandle = document.createElement('div');
    resizeHandle.className = 'jx-img-resize-handle';
    resizeHandle.title = t('selection.resizeTitle');
    resizeHandle.appendChild(createResizeGripIcon());
    resizeHandle.addEventListener('pointerdown', startResize);
    resizeHandle.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      userCardSize = null;
      applyCardMetrics();
      scheduleLayoutSync();
    });

    cardEl.append(header, preview, bodyEl, footer, resizeHandle);
    cardAnchor.appendChild(cardEl);
    mounted.shadow.append(badgeBtn, cardAnchor);
  };

  const processHoverPointer = () => {
    hoverRaf = null;
    const info = pendingPointer;
    pendingPointer = null;
    if (!info || !settings.enableImageExplain) return;

    const target = findImageUnderPointer(info.target, info.x, info.y);
    if (target) {
      if (badgeHideTimer !== null) {
        window.clearTimeout(badgeHideTimer);
        badgeHideTimer = null;
      }
      hoveredTarget = target;
      ensureMounted();
      positionBadgeOnImage(target);
    } else if (hoveredTarget) {
      scheduleHideBadge();
    }
  };

  const handlePointerMove = (event: PointerEvent) => {
    if (!settings.enableImageExplain) return;
    if (host && event.composedPath().includes(host)) return;
    pendingPointer = { target: event.target, x: event.clientX, y: event.clientY };
    if (hoverRaf === null) {
      hoverRaf = window.requestAnimationFrame(processHoverPointer);
    }
  };

  const handleMouseDown = (event: MouseEvent) => {
    if (!cardOpen) return;
    if (host && event.composedPath().includes(host)) return;
    if (pinned) return;
    closeCard();
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && cardOpen) closeCard();
  };

  const handleScroll = () => {
    if (hoveredTarget) hideBadge();
  };

  const handleResize = () => {
    if (hoveredTarget) positionBadgeOnImage(hoveredTarget);
    if (cardOpen) {
      applyCardMetrics();
      positionCardNow();
    }
  };

  document.addEventListener('pointermove', handlePointerMove, { passive: true, capture: true });
  document.addEventListener('mousedown', handleMouseDown, true);
  document.addEventListener('keydown', handleKeyDown, true);
  window.addEventListener('scroll', handleScroll, { passive: true, capture: true });
  window.addEventListener('resize', handleResize, { passive: true });

  return {
    updateSettings(next: UserSettings) {
      settings = next;
      if (!settings.enableImageExplain) {
        hideBadge();
      }
    },
    destroy() {
      hideBadge();
      closeCard();
      if (hoverRaf !== null) window.cancelAnimationFrame(hoverRaf);
      if (copyTimer !== null) window.clearTimeout(copyTimer);
      document.removeEventListener('pointermove', handlePointerMove, true);
      document.removeEventListener('mousedown', handleMouseDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
      streamClient.dispose();
      host?.remove();
      host = null;
    },
  };
}
