import './style.css';
import { createHoverTranslateController } from '@/entrypoints/content/hover-controller';
import { createGenericVideoSubtitleController } from '@/entrypoints/content/generic-video-subtitle';
import { createImagePopoverController } from '@/entrypoints/content/image-popover';
import { createNetflixSubtitleController } from '@/entrypoints/content/netflix-subtitle';
import { PageTranslator } from '@/entrypoints/content/page-translator';
import { createReadingHooksController } from '@/entrypoints/content/reading-hooks';
import { createSelectionPopoverController } from '@/entrypoints/content/selection-popover';
import { UI_FONT_STACK, mountShadowHost } from '@/entrypoints/content/shadow-ui';
import { createYouTubeSubtitleController } from '@/entrypoints/content/youtube-subtitle';
import { t } from '@/lib/i18n';
import { sendToBackground, type TabMessage } from '@/lib/messaging';
import { detectPageIsTargetLanguage } from '@/lib/page/language';
import {
  isEditableShortcutTarget,
  isTogglePageShortcutEvent,
  shouldUseFallbackToggleShortcut,
} from '@/lib/page/toggle-shortcut';
import { createDefaultSettings, getToggleShortcutLabel } from '@/lib/settings/defaults';
import { applySitePolicyToSettings, getSitePolicy, normalizeHostname } from '@/lib/settings/storage';
import {
  NF_INTERCEPTOR_SOURCE,
  isNetflixHost,
  parseNetflixWatchId,
} from '@/lib/subtitles/platforms';
import { getEngineScopeKey, resolveEngine } from '@/lib/translation/engine';
import { getGlossaryFingerprint } from '@/lib/translation/glossary';
import type { DisplayMode, PageTranslationState, UserSettings } from '@/types';

const FLOATING_HOST_ID = 'juxta-floating-root';

const FLOATING_STYLES = `
  .jx-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 5px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.96);
    border: 1px solid rgba(15, 23, 42, 0.12);
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.14);
    backdrop-filter: blur(8px);
    transition: transform 0.15s ease, box-shadow 0.15s ease;
  }
  .jx-pill:hover {
    transform: translateY(-1px);
    box-shadow: 0 10px 28px rgba(15, 23, 42, 0.18);
  }
  button {
    border: none;
    cursor: pointer;
    font: inherit;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    border-radius: 999px;
    transition: background 0.15s ease, color 0.15s ease, opacity 0.15s ease;
  }
  .jx-main {
    background: #2563eb;
    color: #ffffff;
    padding: 7px 13px;
    font-size: 13px;
    font-weight: 600;
  }
  .jx-main:hover { background: #1d4ed8; }
  .jx-main.running { background: #0f172a; }
  .jx-main.running:hover { background: #1e293b; }
  .jx-main.hidden { display: none; }
  .jx-seg-group {
    display: none;
    align-items: center;
    gap: 2px;
  }
  .jx-seg-group.visible { display: inline-flex; }
  .jx-seg {
    background: transparent;
    color: #475569;
    padding: 6px 10px;
    font-size: 12px;
    font-weight: 500;
  }
  .jx-seg:hover {
    background: #f1f5f9;
    color: #0f172a;
  }
  .jx-seg.selected {
    background: #0f172a;
    color: #ffffff;
    font-weight: 600;
  }
  .jx-seg.selected:hover {
    background: #1e293b;
    color: #ffffff;
  }
  .jx-hide-site {
    display: none;
    width: 24px;
    height: 24px;
    justify-content: center;
    padding: 0;
    background: transparent;
    color: #94a3b8;
    font-size: 12px;
    line-height: 1;
  }
  .jx-pill:hover .jx-hide-site { display: inline-flex; }
  .jx-hide-site:hover { background: #f1f5f9; color: #334155; }
  .jx-dot {
    width: 7px;
    height: 7px;
    border-radius: 999px;
    background: #93c5fd;
    flex-shrink: 0;
  }
  .jx-dot.running {
    background: #34d399;
    box-shadow: 0 0 0 3px rgba(52, 211, 153, 0.28);
  }
  .jx-dot.done { background: #4ade80; }
`;

function createFloatingController(
  onToggleTranslate: () => void,
  onSetDisplayMode: (mode: DisplayMode) => void,
  onHideOnSite: () => void,
) {
  let host: HTMLDivElement | null = null;
  let mainBtn: HTMLButtonElement | null = null;
  let segGroup: HTMLDivElement | null = null;
  let segOriginalBtn: HTMLButtonElement | null = null;
  let segBilingualBtn: HTMLButtonElement | null = null;
  let segReplaceBtn: HTMLButtonElement | null = null;
  let segBilingualDot: HTMLSpanElement | null = null;
  let segReplaceDot: HTMLSpanElement | null = null;
  let labelEl: HTMLSpanElement | null = null;
  let dotEl: HTMLSpanElement | null = null;

  const ensureMounted = () => {
    if (host && host.isConnected) return;
    if (!document.body) return;

    const mounted = mountShadowHost({
      id: FLOATING_HOST_ID,
      cssText: `position:fixed;right:20px;bottom:24px;z-index:2147483646;font-family:${UI_FONT_STACK};`,
      styles: FLOATING_STYLES,
      mode: 'closed',
    });
    host = mounted.host;

    const pill = document.createElement('div');
    pill.className = 'jx-pill';

    mainBtn = document.createElement('button');
    mainBtn.className = 'jx-main';
    mainBtn.type = 'button';
    mainBtn.title = t('pill.titleIdle', { shortcut: getToggleShortcutLabel() });

    dotEl = document.createElement('span');
    dotEl.className = 'jx-dot';
    labelEl = document.createElement('span');
    labelEl.textContent = t('pill.translate');
    mainBtn.append(dotEl, labelEl);
    mainBtn.addEventListener('click', onToggleTranslate);

    segGroup = document.createElement('div');
    segGroup.className = 'jx-seg-group';
    segGroup.setAttribute('role', 'group');

    segOriginalBtn = document.createElement('button');
    segOriginalBtn.className = 'jx-seg';
    segOriginalBtn.type = 'button';
    segOriginalBtn.textContent = t('pill.original');
    segOriginalBtn.title = t('pill.titleActive', { shortcut: getToggleShortcutLabel() });
    segOriginalBtn.addEventListener('click', onToggleTranslate);

    segBilingualBtn = document.createElement('button');
    segBilingualBtn.className = 'jx-seg';
    segBilingualBtn.type = 'button';
    segBilingualBtn.title = t('pill.switchModeTitle');
    segBilingualDot = document.createElement('span');
    segBilingualDot.className = 'jx-dot done';
    segBilingualBtn.append(segBilingualDot, document.createTextNode(t('pill.bilingual')));
    segBilingualBtn.addEventListener('click', () => onSetDisplayMode('bilingual'));

    segReplaceBtn = document.createElement('button');
    segReplaceBtn.className = 'jx-seg';
    segReplaceBtn.type = 'button';
    segReplaceBtn.title = t('pill.switchModeTitle');
    segReplaceDot = document.createElement('span');
    segReplaceDot.className = 'jx-dot done';
    segReplaceBtn.append(segReplaceDot, document.createTextNode(t('pill.replace')));
    segReplaceBtn.addEventListener('click', () => onSetDisplayMode('replace'));

    segGroup.append(segOriginalBtn, segBilingualBtn, segReplaceBtn);

    const hideSiteBtn = document.createElement('button');
    hideSiteBtn.className = 'jx-hide-site';
    hideSiteBtn.type = 'button';
    hideSiteBtn.title = t('pill.hideDomainTitle');
    hideSiteBtn.textContent = '✕';
    hideSiteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onHideOnSite();
    });

    pill.append(mainBtn, segGroup, hideSiteBtn);
    mounted.shadow.appendChild(pill);
  };

  return {
    setVisible(visible: boolean) {
      if (visible) {
        ensureMounted();
        if (host) host.style.display = 'block';
      } else if (host) {
        host.style.display = 'none';
      }
    },
    update(state: PageTranslationState) {
      if (
        !mainBtn ||
        !segGroup ||
        !segOriginalBtn ||
        !segBilingualBtn ||
        !segReplaceBtn ||
        !segBilingualDot ||
        !segReplaceDot ||
        !labelEl ||
        !dotEl
      ) {
        return;
      }

      const shortcut = getToggleShortcutLabel();
      const showSegments = state.active && state.translatingBlocks === 0;
      mainBtn.classList.toggle('hidden', showSegments);
      segGroup.classList.toggle('visible', showSegments);

      if (!state.active) {
        mainBtn.classList.remove('running');
        mainBtn.title = t('pill.titleIdle', { shortcut });
        dotEl.className = 'jx-dot';
        labelEl.textContent = t('pill.translate');
      } else if (state.translatingBlocks > 0) {
        mainBtn.classList.add('running');
        mainBtn.title = t('pill.titleActive', { shortcut });
        dotEl.className = 'jx-dot running';
        const requested = state.translatedBlocks + state.translatingBlocks;
        const pct = requested > 0 ? Math.round((state.translatedBlocks / requested) * 100) : 0;
        labelEl.textContent = t('pill.translating', { pct });
      } else {
        const isBilingual = state.displayMode === 'bilingual';
        segOriginalBtn.title = t('pill.titleActive', { shortcut });
        segOriginalBtn.setAttribute('aria-pressed', 'false');
        segBilingualBtn.classList.toggle('selected', isBilingual);
        segBilingualBtn.setAttribute('aria-pressed', isBilingual ? 'true' : 'false');
        segBilingualDot.style.display = isBilingual ? 'inline-block' : 'none';
        segReplaceBtn.classList.toggle('selected', !isBilingual);
        segReplaceBtn.setAttribute('aria-pressed', !isBilingual ? 'true' : 'false');
        segReplaceDot.style.display = !isBilingual ? 'inline-block' : 'none';
      }
    },
  };
}

export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  runAt: 'document_idle',
  async main() {
    const translator = new PageTranslator();
    let boundCommandShortcut: string | null = null;
    let lastShortcutCheckAt = 0;
    let lastKeyboardToggleAt = 0;

    const refreshBoundShortcut = () => {
      const now = Date.now();
      if (now - lastShortcutCheckAt < 2000) return;
      lastShortcutCheckAt = now;
      sendToBackground({ type: 'GET_TOGGLE_SHORTCUT' })
        .then((res) => {
          boundCommandShortcut = typeof res?.shortcut === 'string' ? res.shortcut : '';
        })
        .catch(() => {
          if (boundCommandShortcut === null) boundCommandShortcut = '';
        });
    };

    const toggleFromShortcut = () => {
      const now = Date.now();
      if (now - lastKeyboardToggleAt < 250) return;
      lastKeyboardToggleAt = now;
      translator.toggle();
    };

    const [loadedSettings, initialShortcut] = await Promise.all([
      sendToBackground({ type: 'GET_SETTINGS' }).catch(() => createDefaultSettings()),
      sendToBackground({ type: 'GET_TOGGLE_SHORTCUT' }).catch(() => ({ shortcut: '' })),
    ]);
    let currentSettings: UserSettings = loadedSettings;
    boundCommandShortcut = typeof initialShortcut?.shortcut === 'string' ? initialShortcut.shortcut : '';
    lastShortcutCheckAt = Date.now();
    const hostname = normalizeHostname(window.location.hostname || '');
    let pageIsTargetLang = detectPageIsTargetLanguage(document, currentSettings.targetLang);

    const sitePolicy = () => (hostname ? getSitePolicy(currentSettings, hostname) : 'auto');
    const effective = (s: UserSettings) =>
      hostname ? applySitePolicyToSettings(s, hostname) : s;

    const getEnrichedState = (): PageTranslationState => ({
      ...translator.getState(),
      hostname,
      pageIsTargetLang,
      sitePolicy: sitePolicy(),
    });

    const computeFloatingVisibility = (state: PageTranslationState): boolean => {
      if (isNetflixHost(hostname) && Boolean(parseNetflixWatchId()) && !state.active) {
        return false;
      }
      if (currentSettings.floatingButtonMode === 'never') return false;
      if (sitePolicy() === 'never' && !state.active) return false;
      if (hostname && currentSettings.hiddenFloatingDomains.includes(hostname)) return false;
      if (currentSettings.floatingButtonMode === 'always') return true;
      return !pageIsTargetLang || state.active;
    };

    const applySettings = (settings: UserSettings) => {
      const langChanged = settings.targetLang !== currentSettings.targetLang;
      currentSettings = settings;
      if (langChanged) {
        pageIsTargetLang = detectPageIsTargetLanguage(document, settings.targetLang);
      }
      translator.configure({
        targetLang: settings.targetLang,
        displayMode: settings.displayMode,
        theme: settings.theme,
        cacheScope: getEngineScopeKey(
          resolveEngine(settings),
          getGlossaryFingerprint(settings.glossary),
        ),
      });
    };

    const floating = createFloatingController(
      () => translator.toggle(),
      (next: DisplayMode) => {
        if (translator.getState().displayMode === next) return;
        translator.configure({ displayMode: next });
        sendToBackground({ type: 'PATCH_SETTINGS', patch: { displayMode: next } }).catch(() => {});
      },
      () => {
        if (!hostname) return;
        currentSettings = {
          ...currentSettings,
          hiddenFloatingDomains: Array.from(
            new Set([...currentSettings.hiddenFloatingDomains, hostname]),
          ),
        };
        syncFloating();
        sendToBackground({
          type: 'PATCH_SETTINGS',
          patch: { hideFloatingButtonHere: true },
        }).catch(() => {});
      },
    );

    const syncFloating = (state: PageTranslationState = translator.getState()) => {
      floating.setVisible(computeFloatingVisibility(state));
      floating.update(state);
    };

    const selectionPopover = createSelectionPopoverController(effective(currentSettings));
    const imagePopover = createImagePopoverController(effective(currentSettings));
    const readingHooks = createReadingHooksController(effective(currentSettings));
    const hoverController = createHoverTranslateController(effective(currentSettings), (block) => {
      translator.toggleSingleBlock(block);
    });
    const youtubeSubtitle = createYouTubeSubtitleController(effective(currentSettings));
    const netflixSubtitle = createNetflixSubtitleController(effective(currentSettings));
    const genericVideoSubtitle = createGenericVideoSubtitleController(effective(currentSettings));
    const activeVideoSubtitle = youtubeSubtitle ?? genericVideoSubtitle;

    if (isNetflixHost(hostname)) {
      window.addEventListener('popstate', () => syncFloating());
      window.addEventListener('message', (event) => {
        if (event.source !== window) return;
        const data = event.data as { source?: string; type?: string } | undefined;
        if (data?.source === NF_INTERCEPTOR_SOURCE && data.type === 'PLAYER_NAVIGATED') {
          if (parseNetflixWatchId() && translator.getState().active) {
            translator.stop();
          }
          syncFloating();
        }
      });
    }

    const maybeAutoTranslate = () => {
      if (sitePolicy() === 'always' && !pageIsTargetLang && !translator.getState().active) {
        translator.start();
      }
    };

    applySettings(currentSettings);
    syncFloating();

    window.setTimeout(() => {
      const rechecked = detectPageIsTargetLanguage(document, currentSettings.targetLang);
      if (rechecked !== pageIsTargetLang) {
        pageIsTargetLang = rechecked;
        syncFloating();
      }
      maybeAutoTranslate();
    }, 1200);
    maybeAutoTranslate();

    translator.onStateChange((state) => syncFloating(state));

    // In-page Option+S (macOS) / Alt+S fallback when the browser command shortcut is unbound
    // (e.g., silent conflict with another extension on fresh install).
    // Do not stopPropagation so hover-controller observes the combo key and cancels hover preview.
    document.addEventListener(
      'keydown',
      (event: KeyboardEvent) => {
        if (!shouldUseFallbackToggleShortcut(boundCommandShortcut)) return;
        if (!isTogglePageShortcutEvent(event)) return;
        if (isEditableShortcutTarget(event.target)) return;
        event.preventDefault();
        toggleFromShortcut();
      },
      true,
    );
    window.addEventListener('focus', refreshBoundShortcut);

    chrome.runtime.onMessage.addListener((rawMessage: unknown, sender, sendResponse) => {
      if (sender.id && sender.id !== chrome.runtime.id) return false;
      const msg = rawMessage as TabMessage;
      if (!msg || typeof msg !== 'object') return false;

      if (msg.type === 'SETTINGS_CHANGED') {
        const next = msg.settings;
        applySettings(next);
        const eff = effective(next);
        selectionPopover.updateSettings(eff);
        imagePopover.updateSettings(eff);
        readingHooks.updateSettings(eff);
        hoverController.updateSettings(eff);
        youtubeSubtitle?.updateSettings(eff);
        netflixSubtitle?.updateSettings(eff);
        genericVideoSubtitle?.updateSettings(eff);
        maybeAutoTranslate();
        syncFloating();
        return false;
      }
      if (msg.type === 'GET_PAGE_STATUS') {
        sendResponse(getEnrichedState());
        return false;
      }
      if (msg.type === 'TOGGLE_TRANSLATE') {
        toggleFromShortcut();
        sendResponse(getEnrichedState());
        return false;
      }
      if (msg.type === 'SET_DISPLAY_MODE') {
        translator.configure({ displayMode: msg.mode });
        sendResponse(getEnrichedState());
        return false;
      }
      if (msg.type === 'GET_PAGE_VIDEO_ASR_STATUS') {
        const status = activeVideoSubtitle?.getLiveAsrStatus?.() ?? {
          hasVideo: false,
          active: false,
        };
        const hasChildYtEmbed = Boolean(
          document.querySelector(
            'iframe[src*="youtube.com/embed"], iframe[src*="youtube-nocookie.com/embed"]',
          ),
        );
        if (!status.hasVideo && hasChildYtEmbed) {
          return false;
        }
        sendResponse(status);
        return false;
      }
      if (msg.type === 'TOGGLE_PAGE_VIDEO_ASR') {
        const status = activeVideoSubtitle?.getLiveAsrStatus?.();
        const hasChildYtEmbed = Boolean(
          document.querySelector(
            'iframe[src*="youtube.com/embed"], iframe[src*="youtube-nocookie.com/embed"]',
          ),
        );
        if (!status?.hasVideo && hasChildYtEmbed) {
          return false;
        }
        if (!activeVideoSubtitle?.toggleLiveAsr) {
          sendResponse({ ok: false, active: false, reason: 'no-video' });
          return false;
        }
        activeVideoSubtitle
          .toggleLiveAsr()
          .then((res) => sendResponse(res))
          .catch(() => sendResponse({ ok: false, active: false, reason: 'unsupported' }));
        return true;
      }
      if (msg.type === 'INGEST_TAB_ASR_CUE') {
        activeVideoSubtitle?.ingestExternalAsrCue?.(msg);
        return false;
      }
      if (msg.type === 'TAB_ASR_STATE_CHANGED') {
        activeVideoSubtitle?.setTabAsrActive?.(msg.active, msg.error);
        return false;
      }
      if (msg.type === 'RETRANSLATE_PAGE') {
        sendToBackground({ type: 'GET_SETTINGS' })
          .then((latest) => {
            applySettings(latest);
            translator.retranslate({ fresh: true });
            sendResponse(getEnrichedState());
          })
          .catch(() => sendResponse(getEnrichedState()));
        return true;
      }
      return false;
    });
  },
});
