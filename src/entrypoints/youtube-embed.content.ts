import { createYouTubeSubtitleController } from '@/entrypoints/content/youtube-subtitle';
import { sendToBackground, type TabMessage } from '@/lib/messaging';
import { createDefaultSettings } from '@/lib/settings/defaults';
import { applySitePolicyToSettings, normalizeHostname } from '@/lib/settings/storage';
import { createEmbedOptInGuard } from '@/lib/subtitles/platforms';
import type { UserSettings } from '@/types';

/**
 * Bilingual subtitle mounting for YouTube `/embed/*` iframes on third-party sites.
 * Starts disabled by default on third-party embeds (user clicks the player pill to enable)
 * so hidden autoplay iframes on external webpages can never silently consume BYOK API quota.
 */
export default defineContentScript({
  matches: [
    '*://*.youtube.com/embed/*',
    '*://youtube.com/embed/*',
    '*://*.youtube-nocookie.com/embed/*',
    '*://youtube-nocookie.com/embed/*',
  ],
  allFrames: true,
  runAt: 'document_idle',
  async main() {
    if (window === window.top) return;

    const hostname = normalizeHostname(window.location.hostname);
    const optInGuard = createEmbedOptInGuard();
    const effective = (s: UserSettings): UserSettings =>
      optInGuard.apply(applySitePolicyToSettings(s, hostname));

    const initial = await sendToBackground({ type: 'GET_SETTINGS' }).catch(() =>
      createDefaultSettings(),
    );
    const controller = createYouTubeSubtitleController(effective(initial), {
      onUserToggle(enabled) {
        optInGuard.setOptedIn(enabled);
      },
    });
    if (!controller) return;

    chrome.runtime.onMessage.addListener((raw: unknown, sender, sendResponse) => {
      if (sender.id && sender.id !== chrome.runtime.id) return false;
      const msg = raw as TabMessage;
      if (msg?.type === 'SETTINGS_CHANGED') {
        controller.updateSettings(effective(msg.settings));
        return false;
      }
      if (msg?.type === 'GET_PAGE_VIDEO_ASR_STATUS' && controller.getLiveAsrStatus) {
        sendResponse(controller.getLiveAsrStatus());
        return false;
      }
      if (msg?.type === 'TOGGLE_PAGE_VIDEO_ASR' && controller.toggleLiveAsr) {
        controller
          .toggleLiveAsr()
          .then((res) => sendResponse(res))
          .catch(() => sendResponse({ ok: false, active: false, reason: 'unsupported' }));
        return true;
      }
      if (msg?.type === 'INGEST_TAB_ASR_CUE') {
        controller.ingestExternalAsrCue?.(msg);
        return false;
      }
      if (msg?.type === 'TAB_ASR_STATE_CHANGED') {
        controller.setTabAsrActive?.(msg.active, msg.error);
        return false;
      }
      return false;
    });
  },
});
