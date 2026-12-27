import { SafeUserError } from '@/lib/http';
import { t } from '@/lib/i18n';

let creating: Promise<void> | null = null;

/**
 * Shared single-instance MV3 offscreen document host supporting both Chrome on-device
 * Translator API (`DOM_PARSER`) and tab audio capture (`USER_MEDIA` + `AUDIO_PLAYBACK`).
 */
export async function ensureOffscreenDocument(): Promise<void> {
  if (
    import.meta.env.FIREFOX ||
    typeof chrome.runtime?.getContexts !== 'function' ||
    typeof chrome.offscreen?.createDocument !== 'function'
  ) {
    throw new SafeUserError(t('error.chromeAi.unsupported'));
  }
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    documentUrls: [chrome.runtime.getURL('offscreen.html')],
  });
  if (contexts.length > 0) return;

  creating ??= chrome.offscreen
    .createDocument({
      url: 'offscreen.html',
      reasons: [
        chrome.offscreen.Reason.DOM_PARSER,
        chrome.offscreen.Reason.USER_MEDIA,
        chrome.offscreen.Reason.AUDIO_PLAYBACK,
      ],
      justification:
        'Run Chrome on-device Translator API and optional user-initiated tab audio transcription.',
    })
    .finally(() => {
      creating = null;
    });
  await creating;
}
