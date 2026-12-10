import hookPanelStyles from '@/entrypoints/content/reading-hooks.css?inline';
import { UI_FONT_STACK, mountShadowHost } from '@/entrypoints/content/shadow-ui';
import {
  extractHookPayload,
  isDomainAllowedForBridge,
  matchesHookUrlPattern,
} from '@/lib/hooks/extractor';
import { sanitizeHookRule } from '@/lib/hooks/presets';
import { t } from '@/lib/i18n';
import { sendToBackground } from '@/lib/messaging';
import {
  clampPopoverPosition,
  clampResizedCard,
  computeCardPlacement,
  type CardSize,
  type PlacementSide,
  type SelectionRect,
} from '@/lib/page/popover-layout';
import { normalizeHostname } from '@/lib/settings/storage';
import { createStreamClient } from '@/lib/stream-client';
import { getEngineScopeKey, resolveEngine, resolveLlmProfile } from '@/lib/translation/engine';
import { getGlossaryFingerprint } from '@/lib/translation/glossary';
import type { ReadingHookRule, UserSettings } from '@/types';

const HOOK_PANEL_HOST_ID = 'juxta-reading-hook-root';
const HOOK_BAR_ATTR = 'data-jx-hook-bar';
const MAX_MATCHES_PER_RULE = 120;
const MAX_RUNTIME_USERSCRIPT_RULES = 12;
const DEFAULT_CARD_WIDTH = 480;
const SVG_NS = 'http://www.w3.org/2000/svg';

interface ActiveHookTab {
  id: string;
  label: string;
  prompt: string;
  extractor?: ReadingHookRule['extractor'];
}

interface ActiveHookTarget {
  key: string;
  /** Live DOM element for declarative rules, or null for ad-hoc userscript `juxta:run`. */
  element: Element | null;
  tabs: ActiveHookTab[];
  activeTabId: string;
  /** Pre-supplied payload when triggered via `juxta:run`. */
  directPayload?: {
    text: string;
    title: string;
    heading: string;
    caption: string;
    metaLabel: string;
  };
  rect: SelectionRect;
}

interface CachedHookResult {
  text: string;
  engineLabel: string;
}

interface UserscriptRunDetail {
  title?: unknown;
  heading?: unknown;
  caption?: unknown;
  prompt?: unknown;
  text?: unknown;
  anchorRect?: {
    left?: unknown;
    top?: unknown;
    right?: unknown;
    bottom?: unknown;
    width?: unknown;
    height?: unknown;
  };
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

function toSelectionRect(raw: DOMRect | UserscriptRunDetail['anchorRect'] | undefined): SelectionRect {
  if (raw && typeof raw === 'object') {
    const left = Number(raw.left);
    const top = Number(raw.top);
    const width = Number(raw.width) || 0;
    const height = Number(raw.height) || 0;
    if (Number.isFinite(left) && Number.isFinite(top)) {
      return {
        left,
        top,
        width,
        height,
        right: Number.isFinite(Number(raw.right)) ? Number(raw.right) : left + width,
        bottom: Number.isFinite(Number(raw.bottom)) ? Number(raw.bottom) : top + height,
      };
    }
  }
  const x = Math.max(24, window.innerWidth - DEFAULT_CARD_WIDTH - 24);
  return { left: x, top: 64, right: x + 40, bottom: 84, width: 40, height: 20 };
}

export interface ReadingHooksController {
  updateSettings(settings: UserSettings): void;
  destroy(): void;
}

export function createReadingHooksController(
  initialSettings: UserSettings,
): ReadingHooksController {
  let settings = initialSettings;
  const hostname = normalizeHostname(window.location.hostname || '');
  const streamClient = createStreamClient();
  const cache = new Map<string, CachedHookResult>();
  const elementIdMap = new WeakMap<Element, string>();
  let nextElementUid = 1;
  let runtimeUserscriptRules: ReadingHookRule[] = [];
  let announcedBridge = false;

  let host: HTMLDivElement | null = null;
  let cardAnchor: HTMLDivElement | null = null;
  let cardEl: HTMLDivElement | null = null;
  let headerLeftEl: HTMLDivElement | null = null;
  let copyBtn: HTMLButtonElement | null = null;
  let pinBtn: HTMLButtonElement | null = null;
  let metaHeadingEl: HTMLSpanElement | null = null;
  let metaSizeEl: HTMLSpanElement | null = null;
  let bodyEl: HTMLDivElement | null = null;
  let footerModelEl: HTMLSpanElement | null = null;

  let observer: MutationObserver | null = null;
  let rescanTimer: number | null = null;
  let activeAbort: AbortController | null = null;
  let copyTimer: number | null = null;
  let repositionRaf: number | null = null;
  let activePointerCleanup: (() => void) | null = null;

  let cardOpen = false;
  let lastTrustedGestureAt = 0;
  let currentTarget: ActiveHookTarget | null = null;
  let currentMetaHeading = '';
  let currentMetaSize = '';
  let status: 'idle' | 'streaming' | 'done' | 'error' | 'needKey' = 'idle';
  let resultText = '';
  let errorText = '';
  let engineLabel = '';
  let copied = false;
  let pinned = false;
  let userMoved = false;
  let userCardSize: CardSize | null = null;
  let lockedPlacementSide: PlacementSide | undefined;

  const getViewport = () => ({ width: window.innerWidth, height: window.innerHeight });

  const getElementKey = (el: Element): string => {
    let id = elementIdMap.get(el);
    if (!id) {
      id = `el-${nextElementUid++}`;
      elementIdMap.set(el, id);
    }
    return id;
  };

  const isBridgePermitted = (): boolean =>
    Boolean(
      settings.readingHooks?.enableUserscriptBridge &&
        isDomainAllowedForBridge(hostname, settings.readingHooks.userscriptBridgeDomains),
    );

  const getLlmEngineScope = (): string => {
    const resolved = resolveEngine(settings);
    const llm = resolved.kind === 'llm' ? resolved.profile : resolveLlmProfile(settings);
    if (!llm) return `none:${settings.targetLang}`;
    return `${getEngineScopeKey({ kind: 'llm', profile: llm }, getGlossaryFingerprint(settings.glossary))}:${settings.targetLang}`;
  };

  const cancelActiveRequest = () => {
    activeAbort?.abort();
    activeAbort = null;
  };

  const stopPointerInteraction = () => {
    activePointerCleanup?.();
    activePointerCleanup = null;
  };

  const clearInjectedBars = () => {
    document.querySelectorAll(`[${HOOK_BAR_ATTR}="1"]`).forEach((node) => node.remove());
  };

  const getMatchingRulesForPage = (): ReadingHookRule[] => {
    const href = window.location.href;
    const configured =
      settings.readingHooks?.enabled !== false
        ? (settings.readingHooks?.rules ?? []).filter(
            (r) => r.enabled && matchesHookUrlPattern(r.urlPattern, href),
          )
        : [];
    const runtime = isBridgePermitted() ? runtimeUserscriptRules.filter((r) => r.enabled) : [];
    return [...configured, ...runtime];
  };

  const resolveAnchorForElement = (
    target: Element,
    anchorSelector: string | undefined,
  ): { anchor: Element; inline: boolean } => {
    if (anchorSelector) {
      try {
        const found = target.querySelector(anchorSelector);
        if (found && !found.closest('[data-juxta-ui]')) {
          return { anchor: found, inline: true };
        }
      } catch {
        // ignore invalid anchorSelector
      }
    }
    const autoHeading = target.querySelector(
      ':scope > .ltx_title, :scope > figcaption, :scope > h1, :scope > h2, :scope > h3, :scope > h4',
    );
    if (autoHeading && !autoHeading.closest('[data-juxta-ui]')) {
      return { anchor: autoHeading, inline: true };
    }
    return { anchor: target, inline: false };
  };

  const scanAndMountHooks = () => {
    const rules = getMatchingRulesForPage();
    if (rules.length === 0) {
      clearInjectedBars();
      return;
    }

    const grouped = new Map<Element, ReadingHookRule[]>();
    for (const rule of rules) {
      let matched: NodeListOf<Element>;
      try {
        matched = document.querySelectorAll(rule.selector);
      } catch {
        continue;
      }
      let count = 0;
      for (const el of matched) {
        if (count >= MAX_MATCHES_PER_RULE) break;
        if (el.closest('[data-juxta-ui], nav, .ltx_bibliography, .ltx_page_navbar')) continue;
        const list = grouped.get(el) ?? [];
        if (!list.some((existing) => existing.id === rule.id)) {
          list.push(rule);
          grouped.set(el, list);
        }
        count++;
      }
    }

    const activeBars = new Set<Element>();

    for (const [targetEl, matchedRules] of grouped.entries()) {
      const primaryRule = matchedRules[0];
      const { anchor, inline } = resolveAnchorForElement(targetEl, primaryRule.anchorSelector);
      const signature = matchedRules.map((r) => `${r.id}:${r.buttonLabel}`).join('|');

      const existingBar = Array.from(anchor.children).find(
        (child) => child.getAttribute(HOOK_BAR_ATTR) === '1',
      );
      if (existingBar && existingBar.getAttribute('data-jx-hook-sig') === signature) {
        activeBars.add(existingBar);
        continue;
      }
      existingBar?.remove();

      const bar = document.createElement('span');
      bar.setAttribute('data-juxta-ui', 'true');
      bar.setAttribute(HOOK_BAR_ATTR, '1');
      bar.setAttribute('data-jx-hook-sig', signature);
      bar.className = inline ? 'jx-hook-bar' : 'jx-hook-bar jx-hook-bar--block';

      for (const rule of matchedRules.slice(0, 3)) {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'jx-hook-pill';
        pill.setAttribute('data-jx-hook-id', rule.id);
        pill.title = rule.name;
        const spark = document.createElement('span');
        spark.className = 'jx-hook-pill-spark';
        spark.textContent = '✦';
        const label = document.createElement('span');
        label.textContent = rule.buttonLabel;
        pill.append(spark, label);
        pill.addEventListener('mousedown', (e) => {
          e.stopPropagation();
        });
        pill.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          openDeclarativeHook(targetEl, matchedRules, rule.id, pill.getBoundingClientRect());
        });
        bar.appendChild(pill);
      }

      if (inline) {
        anchor.appendChild(bar);
      } else {
        anchor.prepend(bar);
      }
      activeBars.add(bar);
    }

    document.querySelectorAll(`[${HOOK_BAR_ATTR}="1"]`).forEach((node) => {
      if (!activeBars.has(node)) node.remove();
    });
  };

  const scheduleRescan = () => {
    if (rescanTimer !== null) window.clearTimeout(rescanTimer);
    rescanTimer = window.setTimeout(() => {
      rescanTimer = null;
      scanAndMountHooks();
    }, 250);
  };

  const ensureObserver = () => {
    const shouldObserve = getMatchingRulesForPage().length > 0;
    if (!shouldObserve) {
      observer?.disconnect();
      observer = null;
      return;
    }
    if (observer || !document.body) return;
    observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.target instanceof Element && m.target.closest('[data-juxta-ui]')) continue;
        if (m.addedNodes.length > 0) {
          scheduleRescan();
          return;
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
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
      cardEl.style.maxHeight = `${Math.round(Math.min(viewport.height * 0.74, 640, maxH))}px`;
    }
  };

  const positionCardNow = () => {
    if (!cardAnchor || !cardEl || !currentTarget || !cardOpen) return;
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
      currentTarget.rect,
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
      !headerLeftEl ||
      !copyBtn ||
      !pinBtn ||
      !metaHeadingEl ||
      !metaSizeEl ||
      !bodyEl ||
      !footerModelEl ||
      !currentTarget
    ) {
      return;
    }

    headerLeftEl.replaceChildren();
    if (currentTarget.tabs.length > 1) {
      const tabsWrap = document.createElement('div');
      tabsWrap.className = 'jx-hook-tabs';
      for (const tab of currentTarget.tabs) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `jx-hook-tab${tab.id === currentTarget.activeTabId ? ' active' : ''}`;
        btn.textContent = tab.label;
        btn.addEventListener('click', () => {
          if (!currentTarget) return;
          currentTarget.activeTabId = tab.id;
          runActiveTab(false, true);
        });
        tabsWrap.appendChild(btn);
      }
      headerLeftEl.appendChild(tabsWrap);
    } else {
      const badge = document.createElement('div');
      badge.className = 'jx-hook-title-badge';
      const spark = document.createElement('span');
      spark.className = 'jx-hook-title-spark';
      spark.textContent = '✦';
      const txt = document.createElement('span');
      txt.textContent = currentTarget.tabs[0]?.label || t('hooks.userscriptTitle');
      badge.append(spark, txt);
      headerLeftEl.appendChild(badge);
    }

    pinBtn.classList.toggle('active', pinned);
    pinBtn.title = pinned ? t('selection.unpinTitle') : t('selection.pinTitle');
    pinBtn.setAttribute('aria-pressed', pinned ? 'true' : 'false');
    copyBtn.textContent = copied ? t('common.copied') : t('common.copy');
    copyBtn.style.visibility = resultText.trim() ? 'visible' : 'hidden';

    metaHeadingEl.textContent = currentMetaHeading || document.title || '';
    metaSizeEl.textContent = currentMetaSize;
    footerModelEl.textContent = status === 'needKey' ? '' : engineLabel;

    bodyEl.classList.remove('jx-hook-cursor');
    bodyEl.replaceChildren();

    if (status === 'needKey') {
      const wrap = document.createElement('div');
      wrap.className = 'jx-hook-need-key';
      const msg = document.createElement('span');
      msg.textContent = t('error.noLlm');
      const setup = document.createElement('button');
      setup.type = 'button';
      setup.className = 'jx-hook-setup';
      setup.textContent = t('selection.openSettings');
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
      errWrap.className = 'jx-hook-error';
      const msg = document.createElement('span');
      msg.textContent = errorText;
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'jx-hook-retry';
      retry.textContent = t('common.retry');
      retry.addEventListener('click', () => runActiveTab(true, true));
      errWrap.append(msg, retry);
      bodyEl.appendChild(errWrap);
      scheduleLayoutSync();
      return;
    }

    if (status === 'streaming' && !resultText) {
      const loading = document.createElement('span');
      loading.className = 'jx-hook-loading';
      loading.textContent = t('hooks.loading');
      bodyEl.appendChild(loading);
      scheduleLayoutSync();
      return;
    }

    bodyEl.textContent = resultText;
    if (status === 'streaming') {
      bodyEl.classList.add('jx-hook-cursor');
    }
    scheduleLayoutSync();
  };

  const ensurePanelMounted = () => {
    if (host && host.isConnected) return;
    if (!document.body) return;

    const mounted = mountShadowHost({
      id: HOOK_PANEL_HOST_ID,
      cssText: `position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;font-family:${UI_FONT_STACK};`,
      styles: hookPanelStyles,
      mode: 'closed',
    });
    host = mounted.host;

    cardAnchor = document.createElement('div');
    cardAnchor.className = 'jx-hook-anchor';

    cardEl = document.createElement('div');
    cardEl.className = 'jx-hook-card';

    const header = document.createElement('div');
    header.className = 'jx-hook-header';
    header.addEventListener('pointerdown', startDrag);

    headerLeftEl = document.createElement('div');
    headerLeftEl.style.minWidth = '0';

    const actions = document.createElement('div');
    actions.className = 'jx-hook-actions';

    copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'jx-hook-icon-btn';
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
    regenBtn.className = 'jx-hook-icon-btn';
    regenBtn.textContent = '↻';
    regenBtn.title = t('image.regenerate');
    regenBtn.addEventListener('click', () => runActiveTab(true, true));

    pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'jx-hook-icon-btn jx-hook-pin-btn';
    pinBtn.title = t('selection.pinTitle');
    pinBtn.setAttribute('aria-pressed', 'false');
    pinBtn.appendChild(createPinIcon());
    pinBtn.addEventListener('click', () => {
      pinned = !pinned;
      renderCardContent();
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'jx-hook-icon-btn';
    closeBtn.textContent = '✕';
    closeBtn.title = `${t('common.close')} (Esc)`;
    closeBtn.addEventListener('click', () => closeCard());

    actions.append(copyBtn, regenBtn, pinBtn, closeBtn);
    header.append(headerLeftEl, actions);

    const meta = document.createElement('div');
    meta.className = 'jx-hook-meta';
    metaHeadingEl = document.createElement('span');
    metaHeadingEl.className = 'jx-hook-meta-heading';
    metaSizeEl = document.createElement('span');
    metaSizeEl.className = 'jx-hook-meta-size';
    meta.append(metaHeadingEl, metaSizeEl);

    bodyEl = document.createElement('div');
    bodyEl.className = 'jx-hook-body';

    const footer = document.createElement('div');
    footer.className = 'jx-hook-footer';
    footerModelEl = document.createElement('span');
    const escHint = document.createElement('span');
    escHint.textContent = 'Esc';
    footer.append(footerModelEl, escHint);

    const resizeHandle = document.createElement('div');
    resizeHandle.className = 'jx-hook-resize-handle';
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

    cardEl.append(header, meta, bodyEl, footer, resizeHandle);
    cardAnchor.appendChild(cardEl);
    mounted.shadow.appendChild(cardAnchor);
  };

  const runActiveTab = (force = false, preservePosition = false) => {
    if (!currentTarget) return;
    const activeTab =
      currentTarget.tabs.find((tab) => tab.id === currentTarget!.activeTabId) ??
      currentTarget.tabs[0];
    if (!activeTab) return;

    ensurePanelMounted();
    if (!cardAnchor || !cardEl) return;

    const wasOpen = cardOpen;
    cancelActiveRequest();
    cardOpen = true;
    copied = false;
    if (!preservePosition && !wasOpen) {
      userMoved = false;
      lockedPlacementSide = undefined;
    }

    const payload = currentTarget.directPayload
      ? currentTarget.directPayload
      : currentTarget.element
        ? extractHookPayload(currentTarget.element, activeTab.extractor ?? 'text', document)
        : null;

    currentMetaHeading = payload?.heading || payload?.caption || payload?.title || '';
    currentMetaSize = payload?.metaLabel || '';

    cardAnchor.classList.add('visible');
    applyCardMetrics();
    positionCardNow();

    const resolved = resolveEngine(settings);
    const llmProfile = resolved.kind === 'llm' ? resolved.profile : resolveLlmProfile(settings);
    if (!llmProfile) {
      resultText = '';
      errorText = '';
      engineLabel = '';
      status = 'needKey';
      renderCardContent();
      return;
    }

    if (!payload || !payload.text.trim()) {
      resultText = '';
      errorText = t('hooks.emptyContent');
      engineLabel = `${llmProfile.name} · ${llmProfile.model}`;
      status = 'error';
      renderCardContent();
      return;
    }

    const cacheKey = `${currentTarget.key}::${activeTab.id}::${activeTab.prompt.slice(0, 80)}::${getLlmEngineScope()}`;
    if (!force && cache.has(cacheKey)) {
      const cached = cache.get(cacheKey)!;
      resultText = cached.text;
      engineLabel = cached.engineLabel;
      errorText = '';
      status = 'done';
      renderCardContent();
      return;
    }

    engineLabel = `${llmProfile.name} · ${llmProfile.model}`;
    resultText = '';
    errorText = '';
    status = 'streaming';
    renderCardContent();

    const abortController = new AbortController();
    activeAbort = abortController;

    streamClient
      .streamHookPrompt({
        prompt: activeTab.prompt,
        text: payload.text,
        pageTitle: payload.title || undefined,
        heading: payload.heading || undefined,
        caption: payload.caption || undefined,
        targetLang: settings.targetLang,
        signal: abortController.signal,
        onDelta(delta) {
          if (activeAbort !== abortController) return;
          resultText += delta;
          status = 'streaming';
          renderCardContent();
        },
      })
      .then((res) => {
        if (activeAbort !== abortController) return;
        activeAbort = null;
        engineLabel = res.engineLabel || engineLabel;
        status = 'done';
        if (resultText.trim()) {
          cache.set(cacheKey, { text: resultText.trim(), engineLabel });
        }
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

  const openDeclarativeHook = (
    targetEl: Element,
    rules: ReadingHookRule[],
    activeRuleId: string,
    anchorDomRect: DOMRect,
  ) => {
    currentTarget = {
      key: getElementKey(targetEl),
      element: targetEl,
      tabs: rules.map((r) => ({
        id: r.id,
        label: r.buttonLabel,
        prompt: r.promptTemplate,
        extractor: r.extractor,
      })),
      activeTabId: activeRuleId,
      rect: toSelectionRect(anchorDomRect),
    };
    runActiveTab(false, pinned && cardOpen);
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
    userMoved = false;
    lockedPlacementSide = undefined;
    currentTarget = null;
    cardAnchor?.classList.remove('visible');
  };

  // --- Layer 2: Opt-in, user-activation-gated Userscript Bridge ---
  const announceBridgeIfPermitted = () => {
    if (!isBridgePermitted() || announcedBridge) return;
    announcedBridge = true;
    window.dispatchEvent(new CustomEvent('juxta:bridge-ready', { detail: { version: '1' } }));
  };

  const recordTrustedGesture = (event: Event) => {
    if (event.isTrusted) lastTrustedGestureAt = Date.now();
  };

  const handleUserscriptRun = (event: Event) => {
    if (!isBridgePermitted()) return;
    // Unforgeable security gate: require a recent browser-trusted pointer/key gesture
    // (cannot be spoofed by page scripts or background timers).
    if (Date.now() - lastTrustedGestureAt > 3000) {
      return;
    }
    if (navigator.userActivation && !navigator.userActivation.isActive) {
      return;
    }
    const detail = (event as CustomEvent<UserscriptRunDetail>).detail;
    if (!detail || typeof detail !== 'object') return;
    const prompt = typeof detail.prompt === 'string' ? detail.prompt.trim().slice(0, 4000) : '';
    const text = typeof detail.text === 'string' ? detail.text.trim().slice(0, 24_000) : '';
    if (!prompt || !text) return;

    const title =
      typeof detail.title === 'string' && detail.title.trim()
        ? detail.title.trim().slice(0, 40)
        : t('hooks.userscriptTitle');
    const heading =
      typeof detail.heading === 'string' ? detail.heading.trim().slice(0, 160) : '';
    const caption =
      typeof detail.caption === 'string' ? detail.caption.trim().slice(0, 500) : '';

    currentTarget = {
      key: `us:${title}:${text.length}:${text.slice(0, 48)}`,
      element: null,
      tabs: [{ id: 'userscript', label: title, prompt }],
      activeTabId: 'userscript',
      directPayload: {
        text,
        title: document.title || '',
        heading: heading || title,
        caption,
        metaLabel: `${text.length} chars`,
      },
      rect: toSelectionRect(detail.anchorRect),
    };
    runActiveTab(false, pinned && cardOpen);
  };

  const handleUserscriptRegister = (event: Event) => {
    if (!isBridgePermitted()) return;
    const detail = (event as CustomEvent<{ rules?: unknown }>).detail;
    const rawList = Array.isArray(detail?.rules) ? detail.rules : detail ? [detail] : [];
    const nextRules: ReadingHookRule[] = [];
    for (let i = 0; i < Math.min(rawList.length, MAX_RUNTIME_USERSCRIPT_RULES); i++) {
      const sanitized = sanitizeHookRule(rawList[i], i);
      if (!sanitized) continue;
      nextRules.push({
        ...sanitized,
        id: `us-${sanitized.id.replace(/^us-/, '')}`,
        urlPattern: '*',
        builtIn: false,
      });
    }
    if (nextRules.length === 0) return;
    const merged = new Map<string, ReadingHookRule>();
    for (const r of runtimeUserscriptRules) merged.set(r.id, r);
    for (const r of nextRules) merged.set(r.id, r);
    runtimeUserscriptRules = Array.from(merged.values()).slice(0, MAX_RUNTIME_USERSCRIPT_RULES);
    scanAndMountHooks();
    ensureObserver();
  };

  const handleMouseDown = (event: MouseEvent) => {
    if (!cardOpen) return;
    if (host && event.composedPath().includes(host)) return;
    if (event.target instanceof Element && event.target.closest(`[${HOOK_BAR_ATTR}="1"]`)) return;
    if (pinned) return;
    closeCard();
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && cardOpen) closeCard();
  };

  const handleResize = () => {
    if (!cardOpen) return;
    applyCardMetrics();
    positionCardNow();
  };

  document.addEventListener('pointerdown', recordTrustedGesture, true);
  document.addEventListener('click', recordTrustedGesture, true);
  document.addEventListener('keydown', recordTrustedGesture, true);
  document.addEventListener('mousedown', handleMouseDown, true);
  document.addEventListener('keydown', handleKeyDown, true);
  window.addEventListener('resize', handleResize, { passive: true });
  window.addEventListener('juxta:run', handleUserscriptRun);
  window.addEventListener('juxta:register-hooks', handleUserscriptRegister);

  scanAndMountHooks();
  ensureObserver();
  announceBridgeIfPermitted();

  return {
    updateSettings(next: UserSettings) {
      settings = next;
      if (!isBridgePermitted()) {
        runtimeUserscriptRules = [];
        announcedBridge = false;
      } else {
        announceBridgeIfPermitted();
      }
      scanAndMountHooks();
      ensureObserver();
    },
    destroy() {
      closeCard();
      clearInjectedBars();
      observer?.disconnect();
      observer = null;
      if (rescanTimer !== null) window.clearTimeout(rescanTimer);
      if (copyTimer !== null) window.clearTimeout(copyTimer);
      document.removeEventListener('pointerdown', recordTrustedGesture, true);
      document.removeEventListener('click', recordTrustedGesture, true);
      document.removeEventListener('keydown', recordTrustedGesture, true);
      document.removeEventListener('mousedown', handleMouseDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('juxta:run', handleUserscriptRun);
      window.removeEventListener('juxta:register-hooks', handleUserscriptRegister);
      streamClient.dispose();
      host?.remove();
      host = null;
    },
  };
}
