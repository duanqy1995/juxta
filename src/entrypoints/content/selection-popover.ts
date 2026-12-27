import popoverStyles from '@/entrypoints/content/selection-popover.css?inline';
import { UI_FONT_STACK, mountShadowHost } from '@/entrypoints/content/shadow-ui';
import { t } from '@/lib/i18n';
import { sendToBackground } from '@/lib/messaging';
import { shouldTranslateText } from '@/lib/page/dom-extractor';
import {
  clampPopoverPosition,
  clampResizedCard,
  computeCardPlacement,
  computeInitialCardMetrics,
  type CardSize,
  type PlacementSide,
  type SelectionRect,
} from '@/lib/page/popover-layout';
import { createStreamClient } from '@/lib/stream-client';
import { isSpeechSynthesisSupported, stopSpeaking, toggleSpeakText } from '@/lib/tts/speech';
import {
  getEngineLabel,
  getEngineScopeKey,
  resolveEngine,
  resolveLlmProfile,
  type ResolvedEngine,
} from '@/lib/translation/engine';
import { getGlossaryFingerprint } from '@/lib/translation/glossary';
import { extractSelectionContext } from '@/lib/translation/text-action-prompt';
import type { TextActionMode, UserSettings } from '@/types';

const SELECTION_HOST_ID = 'juxta-selection-root';
const MIN_SELECTION_CHARS = 2;
const MAX_SELECTION_CHARS = 3000;
const SVG_NS = 'http://www.w3.org/2000/svg';

interface SelectionSnapshot {
  text: string;
  context: string;
  pageTitle: string;
  rect: SelectionRect;
}

function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    Boolean(target.closest('input, textarea, select, [contenteditable="true"], [data-juxta-ui]'))
  );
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

export interface SelectionPopoverController {
  updateSettings(settings: UserSettings): void;
  destroy(): void;
}

export function createSelectionPopoverController(
  initialSettings: UserSettings,
): SelectionPopoverController {
  let settings = initialSettings;
  let host: HTMLDivElement | null = null;
  let container: HTMLDivElement | null = null;

  const streamClient = createStreamClient();
  let activeAbort: AbortController | null = null;
  let mouseUpTimer: number | null = null;
  let repositionRaf: number | null = null;
  let activePointerCleanup: (() => void) | null = null;

  let currentSnapshot: SelectionSnapshot | null = null;
  let currentMode: TextActionMode = 'translate';
  let viewState: 'hidden' | 'icon' | 'card' = 'hidden';
  let resultText = '';
  let status: 'idle' | 'streaming' | 'done' | 'error' | 'needKey' = 'idle';
  let errorText = '';
  let copied = false;
  let speaking = false;
  let copyTimer: number | null = null;

  let sourceExpanded = false;
  let pinned = false;
  let userMoved = false;
  let userCardSize: CardSize | null = null;
  let lockedPlacementSide: PlacementSide | undefined;

  const cache = new Map<string, string>();

  let iconBtn: HTMLButtonElement | null = null;
  let cardEl: HTMLDivElement | null = null;
  let tabTranslateBtn: HTMLButtonElement | null = null;
  let tabExplainBtn: HTMLButtonElement | null = null;
  let pinBtn: HTMLButtonElement | null = null;
  let speakBtn: HTMLButtonElement | null = null;
  let copyBtn: HTMLButtonElement | null = null;
  let sourceTextEl: HTMLDivElement | null = null;
  let sourceToggleBtn: HTMLButtonElement | null = null;
  let bodyEl: HTMLDivElement | null = null;
  let footerModelEl: HTMLSpanElement | null = null;

  const getViewport = () => ({ width: window.innerWidth, height: window.innerHeight });

  const getModeEngine = (mode: TextActionMode): ResolvedEngine => {
    const resolved = resolveEngine(settings);
    if (mode === 'explain' && resolved.kind === 'free') {
      const llmProfile = resolveLlmProfile(settings);
      return llmProfile ? { kind: 'llm', profile: llmProfile } : resolved;
    }
    return resolved;
  };

  const getCacheKey = (snap: SelectionSnapshot, mode: TextActionMode): string => {
    const scope = getEngineScopeKey(getModeEngine(mode), getGlossaryFingerprint(settings.glossary));
    return `${scope}:${settings.targetLang}:${mode}:${snap.text}::${snap.context.slice(0, 120)}`;
  };

  const cancelActiveRequest = () => {
    activeAbort?.abort();
    activeAbort = null;
  };

  const stopPointerInteraction = () => {
    activePointerCleanup?.();
    activePointerCleanup = null;
  };

  const updateSourceToggleVisibility = () => {
    if (!sourceTextEl || !sourceToggleBtn) return;
    if (sourceExpanded) {
      sourceToggleBtn.textContent = t('selection.collapseSource');
      sourceToggleBtn.classList.add('visible');
      return;
    }
    const isOverflowing = sourceTextEl.scrollHeight > sourceTextEl.clientHeight + 2;
    sourceToggleBtn.textContent = t('selection.expandSource');
    sourceToggleBtn.classList.toggle('visible', isOverflowing);
  };

  const applyCardMetrics = () => {
    if (!cardEl || !currentSnapshot) return;
    const metrics = computeInitialCardMetrics(
      currentSnapshot.text.length,
      currentMode,
      getViewport(),
      userCardSize,
    );
    cardEl.style.width = `${metrics.width}px`;
    if (metrics.height !== undefined) {
      cardEl.style.height = `${metrics.height}px`;
      cardEl.style.maxHeight = `${metrics.maxHeight}px`;
    } else {
      cardEl.style.removeProperty('height');
      cardEl.style.maxHeight = `${metrics.maxHeight}px`;
    }
  };

  const positionCardNow = () => {
    if (!container || !cardEl || !currentSnapshot || viewState !== 'card') return;
    const viewport = getViewport();
    const width = cardEl.offsetWidth || parseInt(cardEl.style.width, 10) || 380;
    const height = cardEl.offsetHeight || 220;

    if (userMoved || pinned) {
      const curLeft = parseFloat(container.style.left) || 12;
      const curTop = parseFloat(container.style.top) || 12;
      const clamped = clampPopoverPosition(curLeft, curTop, width, height, viewport);
      container.style.left = `${Math.round(clamped.left)}px`;
      container.style.top = `${Math.round(clamped.top)}px`;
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
    container.style.left = `${placed.left}px`;
    container.style.top = `${placed.top}px`;
  };

  const scheduleLayoutSync = () => {
    if (repositionRaf !== null) window.cancelAnimationFrame(repositionRaf);
    repositionRaf = window.requestAnimationFrame(() => {
      repositionRaf = null;
      updateSourceToggleVisibility();
      positionCardNow();
    });
  };

  const startDrag = (event: PointerEvent) => {
    if (event.button !== 0 || !container || !cardEl) return;
    const target = event.target as Element | null;
    if (target?.closest('button, a, input, textarea')) return;

    event.preventDefault();
    stopPointerInteraction();

    const startX = event.clientX;
    const startY = event.clientY;
    const startRect = container.getBoundingClientRect();
    const cardWidth = cardEl.offsetWidth || startRect.width;
    const cardHeight = cardEl.offsetHeight || startRect.height;

    cardEl.classList.add('dragging');

    const onMove = (moveEvent: PointerEvent) => {
      if (!container) return;
      const next = clampPopoverPosition(
        startRect.left + (moveEvent.clientX - startX),
        startRect.top + (moveEvent.clientY - startY),
        cardWidth,
        cardHeight,
        getViewport(),
      );
      userMoved = true;
      container.style.left = `${Math.round(next.left)}px`;
      container.style.top = `${Math.round(next.top)}px`;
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
    if (event.button !== 0 || !container || !cardEl) return;
    event.preventDefault();
    event.stopPropagation();
    stopPointerInteraction();

    const startX = event.clientX;
    const startY = event.clientY;
    const cardRect = cardEl.getBoundingClientRect();

    cardEl.classList.add('resizing');

    const onMove = (moveEvent: PointerEvent) => {
      if (!cardEl) return;
      const resized = clampResizedCard(
        cardRect.width,
        cardRect.height,
        moveEvent.clientX - startX,
        moveEvent.clientY - startY,
        cardRect.left,
        cardRect.top,
        getViewport(),
      );
      userCardSize = resized;
      userMoved = true;
      cardEl.style.width = `${resized.width}px`;
      cardEl.style.height = `${resized.height}px`;
      cardEl.style.maxHeight = `${window.innerHeight - 24}px`;
      updateSourceToggleVisibility();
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

  const ensureMounted = () => {
    if (host && host.isConnected) return;
    if (!document.body) return;

    const mounted = mountShadowHost({
      id: SELECTION_HOST_ID,
      cssText: `position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;font-family:${UI_FONT_STACK};`,
      styles: popoverStyles,
      mode: 'closed',
    });
    host = mounted.host;

    container = document.createElement('div');
    container.className = 'jx-anchor';

    iconBtn = document.createElement('button');
    iconBtn.type = 'button';
    iconBtn.className = 'jx-trigger-btn';
    iconBtn.title = t('selection.triggerTitle');
    const dot = document.createElement('span');
    dot.className = 'jx-trigger-dot';
    const iconLabel = document.createElement('span');
    iconLabel.textContent = t('selection.triggerLabel');
    iconBtn.append(dot, iconLabel);
    iconBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    iconBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openCardAndRun('translate');
    });

    cardEl = document.createElement('div');
    cardEl.className = 'jx-card';

    const header = document.createElement('div');
    header.className = 'jx-header';
    header.addEventListener('pointerdown', startDrag);

    const tabs = document.createElement('div');
    tabs.className = 'jx-tabs';

    tabTranslateBtn = document.createElement('button');
    tabTranslateBtn.type = 'button';
    tabTranslateBtn.className = 'jx-tab';
    tabTranslateBtn.textContent = t('selection.tabTranslate');
    tabTranslateBtn.addEventListener('click', () => openCardAndRun('translate'));

    tabExplainBtn = document.createElement('button');
    tabExplainBtn.type = 'button';
    tabExplainBtn.className = 'jx-tab';
    tabExplainBtn.textContent = t('selection.tabExplain');
    tabExplainBtn.addEventListener('click', () => openCardAndRun('explain'));

    tabs.append(tabTranslateBtn, tabExplainBtn);

    const actions = document.createElement('div');
    actions.className = 'jx-actions';

    speakBtn = document.createElement('button');
    speakBtn.type = 'button';
    speakBtn.className = 'jx-icon-btn';
    speakBtn.title = t('tts.title');
    speakBtn.textContent = t('tts.speak');
    speakBtn.addEventListener('click', () => {
      const textToRead = resultText.trim() || currentSnapshot?.text?.trim() || '';
      if (!textToRead) return;
      toggleSpeakText(textToRead, settings.targetLang, (active) => {
        speaking = active;
        renderCardContent();
      });
    });

    copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'jx-icon-btn';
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

    pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'jx-icon-btn jx-pin-btn';
    pinBtn.title = t('selection.pinTitle');
    pinBtn.setAttribute('aria-pressed', 'false');
    pinBtn.appendChild(createPinIcon());
    pinBtn.addEventListener('click', () => {
      pinned = !pinned;
      renderCardContent();
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'jx-icon-btn';
    closeBtn.textContent = '✕';
    closeBtn.title = `${t('common.close')} (Esc)`;
    closeBtn.addEventListener('click', () => hide());

    actions.append(speakBtn, copyBtn, pinBtn, closeBtn);
    header.append(tabs, actions);

    const sourceWrap = document.createElement('div');
    sourceWrap.className = 'jx-source-wrap';

    sourceTextEl = document.createElement('div');
    sourceTextEl.className = 'jx-source-text';

    sourceToggleBtn = document.createElement('button');
    sourceToggleBtn.type = 'button';
    sourceToggleBtn.className = 'jx-source-toggle';
    sourceToggleBtn.addEventListener('click', () => {
      sourceExpanded = !sourceExpanded;
      sourceTextEl?.classList.toggle('expanded', sourceExpanded);
      updateSourceToggleVisibility();
      scheduleLayoutSync();
    });

    sourceWrap.append(sourceTextEl, sourceToggleBtn);

    bodyEl = document.createElement('div');
    bodyEl.className = 'jx-body';

    const footer = document.createElement('div');
    footer.className = 'jx-footer';
    footerModelEl = document.createElement('span');
    const escHint = document.createElement('span');
    escHint.textContent = 'Esc';
    footer.append(footerModelEl, escHint);

    const resizeHandle = document.createElement('div');
    resizeHandle.className = 'jx-resize-handle';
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

    cardEl.append(header, sourceWrap, bodyEl, footer, resizeHandle);
    container.append(iconBtn, cardEl);
    mounted.shadow.appendChild(container);
  };

  const positionIcon = () => {
    if (!container || !currentSnapshot) return;
    const { rect } = currentSnapshot;
    const viewport = getViewport();
    const spaceBelow = viewport.height - rect.bottom;
    const preferTop = spaceBelow >= 46 ? rect.bottom + 8 : rect.top - 40;
    const pos = clampPopoverPosition(rect.right + 4, preferTop, 52, 32, viewport, 10);
    container.style.left = `${Math.round(pos.left)}px`;
    container.style.top = `${Math.round(pos.top)}px`;
  };

  const renderCardContent = () => {
    if (
      !tabTranslateBtn ||
      !tabExplainBtn ||
      !pinBtn ||
      !sourceTextEl ||
      !bodyEl ||
      !copyBtn ||
      !footerModelEl
    ) {
      return;
    }

    tabTranslateBtn.classList.toggle('active', currentMode === 'translate');
    tabExplainBtn.classList.toggle('active', currentMode === 'explain');
    pinBtn.classList.toggle('active', pinned);
    pinBtn.title = pinned ? t('selection.unpinTitle') : t('selection.pinTitle');
    pinBtn.setAttribute('aria-pressed', pinned ? 'true' : 'false');
    copyBtn.textContent = copied ? t('common.copied') : t('common.copy');
    copyBtn.style.visibility = resultText.trim() ? 'visible' : 'hidden';
    if (speakBtn) {
      const canSpeak =
        isSpeechSynthesisSupported() &&
        Boolean(resultText.trim() || currentSnapshot?.text?.trim());
      speakBtn.style.display = canSpeak ? 'inline-flex' : 'none';
      speakBtn.textContent = speaking ? t('tts.stop') : t('tts.speak');
      speakBtn.classList.toggle('active', speaking);
    }

    const modeEngine = getModeEngine(currentMode);
    footerModelEl.textContent = status === 'needKey' ? '' : getEngineLabel(modeEngine);

    if (currentSnapshot) {
      sourceTextEl.textContent = currentSnapshot.text;
    }
    sourceTextEl.classList.toggle('expanded', sourceExpanded);

    bodyEl.classList.remove('jx-cursor');
    bodyEl.replaceChildren();

    if (status === 'needKey') {
      const wrap = document.createElement('div');
      wrap.className = 'jx-need-key';
      const msg = document.createElement('span');
      msg.textContent = t('error.noLlm');
      const setup = document.createElement('button');
      setup.type = 'button';
      setup.className = 'jx-setup';
      setup.textContent = t('selection.openSettings');
      setup.addEventListener('click', () => {
        sendToBackground({ type: 'OPEN_OPTIONS' }).catch(() => {});
        hide();
      });
      wrap.append(msg, setup);
      bodyEl.appendChild(wrap);
      scheduleLayoutSync();
      return;
    }

    if (status === 'error') {
      const errWrap = document.createElement('div');
      errWrap.className = 'jx-error';
      const msg = document.createElement('span');
      msg.textContent = errorText;
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'jx-retry';
      retry.textContent = t('common.retry');
      retry.addEventListener('click', () => openCardAndRun(currentMode, true));
      errWrap.append(msg, retry);
      bodyEl.appendChild(errWrap);
      scheduleLayoutSync();
      return;
    }

    if (status === 'streaming' && !resultText) {
      const loading = document.createElement('span');
      loading.className = 'jx-loading';
      loading.textContent =
        currentMode === 'explain'
          ? t('selection.loadingExplain')
          : t('selection.loadingTranslate');
      bodyEl.appendChild(loading);
      scheduleLayoutSync();
      return;
    }

    bodyEl.textContent = resultText;
    if (status === 'streaming') {
      bodyEl.classList.add('jx-cursor');
    }
    scheduleLayoutSync();
  };

  const openCardAndRun = (mode: TextActionMode, force = false, preservePosition = false) => {
    if (!currentSnapshot) return;
    const snap = currentSnapshot;
    const modeEngine = getModeEngine(mode);

    ensureMounted();
    if (!container || !iconBtn || !cardEl) return;

    const wasCardOpen = viewState === 'card';
    cancelActiveRequest();
    currentMode = mode;
    viewState = 'card';
    copied = false;
    if (!preservePosition && !wasCardOpen) {
      sourceExpanded = false;
      userMoved = false;
      lockedPlacementSide = undefined;
    }

    iconBtn.style.display = 'none';
    cardEl.style.display = 'flex';
    container.classList.add('visible');

    applyCardMetrics();
    positionCardNow();

    if (mode === 'explain' && modeEngine.kind !== 'llm') {
      resultText = '';
      errorText = '';
      status = 'needKey';
      renderCardContent();
      return;
    }

    const cacheKey = getCacheKey(snap, mode);
    if (!force && cache.has(cacheKey)) {
      resultText = cache.get(cacheKey) ?? '';
      status = 'done';
      errorText = '';
      renderCardContent();
      return;
    }

    resultText = '';
    errorText = '';
    status = 'streaming';
    renderCardContent();

    const abortController = new AbortController();
    activeAbort = abortController;

    streamClient
      .streamTextAction({
        mode,
        text: snap.text,
        context: snap.context,
        pageTitle: snap.pageTitle,
        targetLang: settings.targetLang,
        signal: abortController.signal,
        onDelta(delta) {
          if (activeAbort !== abortController) return;
          resultText += delta;
          status = 'streaming';
          renderCardContent();
        },
      })
      .then(() => {
        if (activeAbort !== abortController) return;
        activeAbort = null;
        status = 'done';
        if (resultText.trim()) cache.set(cacheKey, resultText.trim());
        renderCardContent();
      })
      .catch((err) => {
        if (activeAbort !== abortController || abortController.signal.aborted) return;
        activeAbort = null;
        status = 'error';
        errorText = err instanceof Error ? err.message : t('error.page.generic');
        renderCardContent();
      });
  };

  const showIcon = () => {
    ensureMounted();
    if (!container || !iconBtn || !cardEl) return;
    viewState = 'icon';
    iconBtn.style.display = 'inline-flex';
    cardEl.style.display = 'none';
    container.classList.add('visible');
    positionIcon();
  };

  const hide = () => {
    stopSpeaking();
    speaking = false;
    cancelActiveRequest();
    stopPointerInteraction();
    if (repositionRaf !== null) {
      window.cancelAnimationFrame(repositionRaf);
      repositionRaf = null;
    }
    viewState = 'hidden';
    pinned = false;
    sourceExpanded = false;
    userMoved = false;
    lockedPlacementSide = undefined;
    currentSnapshot = null;
    container?.classList.remove('visible');
  };

  const handleMouseUp = (event: MouseEvent) => {
    if (!settings.enableSelectionTranslate || event.button !== 0) return;
    if (isEditableTarget(event.target)) return;
    if (host && event.composedPath().includes(host)) return;

    if (mouseUpTimer !== null) window.clearTimeout(mouseUpTimer);
    mouseUpTimer = window.setTimeout(() => {
      mouseUpTimer = null;
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;

      const selectedText = selection.toString().replace(/\s+/g, ' ').trim();
      if (selectedText.length < MIN_SELECTION_CHARS || selectedText.length > MAX_SELECTION_CHARS) {
        return;
      }
      if (!shouldTranslateText(selectedText, settings.targetLang)) return;

      const range = selection.getRangeAt(0);
      const rawRect = range.getBoundingClientRect();
      const rect: SelectionRect =
        rawRect.width === 0 && rawRect.height === 0
          ? {
              left: event.clientX,
              top: event.clientY,
              right: event.clientX,
              bottom: event.clientY,
              width: 0,
              height: 0,
            }
          : {
              left: rawRect.left,
              top: rawRect.top,
              right: rawRect.right,
              bottom: rawRect.bottom,
              width: rawRect.width,
              height: rawRect.height,
            };

      currentSnapshot = {
        text: selectedText,
        context: extractSelectionContext(selection),
        pageTitle: document.title || '',
        rect,
      };

      if (pinned && viewState === 'card') {
        sourceExpanded = false;
        openCardAndRun(currentMode, false, true);
      } else if (settings.selectionTriggerMode === 'direct') {
        openCardAndRun('translate');
      } else {
        showIcon();
      }
    }, 16);
  };

  const handleMouseDown = (event: MouseEvent) => {
    if (viewState === 'hidden') return;
    if (host && event.composedPath().includes(host)) return;
    if (pinned && viewState === 'card') return;
    hide();
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && viewState !== 'hidden') hide();
  };

  const handleWindowResize = () => {
    if (viewState !== 'card') return;
    applyCardMetrics();
    positionCardNow();
    updateSourceToggleVisibility();
  };

  document.addEventListener('mouseup', handleMouseUp, true);
  document.addEventListener('mousedown', handleMouseDown, true);
  document.addEventListener('keydown', handleKeyDown, true);
  window.addEventListener('resize', handleWindowResize, { passive: true });

  return {
    updateSettings(next: UserSettings) {
      settings = next;
      if (!settings.enableSelectionTranslate && viewState !== 'hidden') hide();
    },
    destroy() {
      hide();
      if (mouseUpTimer !== null) window.clearTimeout(mouseUpTimer);
      if (copyTimer !== null) window.clearTimeout(copyTimer);
      document.removeEventListener('mouseup', handleMouseUp, true);
      document.removeEventListener('mousedown', handleMouseDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleWindowResize);
      streamClient.dispose();
      host?.remove();
      host = null;
    },
  };
}
