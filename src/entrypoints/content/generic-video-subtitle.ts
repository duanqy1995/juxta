/**
 * Passive, zero-polling HTML5 `<video>` live ASR & bilingual subtitle controller for
 * general websites (Bilibili, X/Twitter videos, Coursera, lecture portals, docs, etc.).
 *
 * Skips YouTube and Netflix (which have dedicated native-track interceptors) and only mounts
 * an unobtrusive subtitle bar when a substantive `<video>` (>= 260×145, non-looping) plays or
 * when the user triggers live ASR from the Juxta Popup.
 */
import {
  createVideoSubtitleEngine,
  type VideoSubtitleController,
} from '@/entrypoints/content/video-subtitle-controller';
import { isNetflixHost } from '@/lib/subtitles/platforms';
import type { UserSettings } from '@/types';

const OVERLAY_HOST_ID = 'juxta-html5-video-overlay-root';
const SIDEBAR_HOST_ID = 'juxta-html5-video-sidebar-root';
const NATIVE_HIDE_STYLE_ID = 'juxta-html5-hide-native-style';

function isDedicatedSubtitlePlatform(): boolean {
  const host = window.location.hostname.toLowerCase();
  if (isNetflixHost(host)) return true;
  return (
    host === 'youtube.com' ||
    host.endsWith('.youtube.com') ||
    host === 'youtube-nocookie.com' ||
    host.endsWith('.youtube-nocookie.com')
  );
}

function isEligibleContentVideo(video: HTMLVideoElement): boolean {
  if (!video.isConnected) return false;
  const rect = video.getBoundingClientRect();
  if (rect.width < 260 || rect.height < 145) return false;
  // Skip short decorative looping background clips
  if (video.loop && Number.isFinite(video.duration) && video.duration > 0 && video.duration < 25) {
    return false;
  }
  return true;
}

function findPrimaryVideoElement(): HTMLVideoElement | null {
  const videos = Array.from(document.querySelectorAll('video')).filter(isEligibleContentVideo);
  if (videos.length === 0) return null;
  // Prefer currently playing video, otherwise largest visible area
  const playing = videos.find((v) => !v.paused && !v.ended);
  if (playing) return playing;
  videos.sort((a, b) => {
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    return rb.width * rb.height - ra.width * ra.height;
  });
  return videos[0] ?? null;
}

function resolveOverlayContainer(video: HTMLVideoElement | null): HTMLElement | null {
  if (!video) return null;
  const fsEl = document.fullscreenElement;
  if (fsEl instanceof HTMLElement && fsEl.contains(video)) {
    return fsEl;
  }
  const parent = video.parentElement;
  if (!parent) return null;
  const style = window.getComputedStyle(parent);
  if (style.position === 'static') {
    parent.style.position = 'relative';
  }
  return parent;
}

export function createGenericVideoSubtitleController(
  initialSettings: UserSettings,
): VideoSubtitleController | null {
  if (isDedicatedSubtitlePlatform()) return null;

  let activeVideo: HTMLVideoElement | null = null;
  let optedIn = false;

  const toOptInSettings = (s: UserSettings): UserSettings =>
    optedIn ? s : { ...s, subtitle: { ...s.subtitle, enabled: false } };

  const engine = createVideoSubtitleEngine(
    {
      platformId: 'html5',
      allowLiveAsr: true,
      overlayHostId: OVERLAY_HOST_ID,
      sidebarHostId: SIDEBAR_HOST_ID,
      shadowMode: 'closed',
      defaultExportName: 'video-subtitles',
      nativeHideStyleId: NATIVE_HIDE_STYLE_ID,
      nativeHideCss: '',
      getVideoElement() {
        if (activeVideo && isEligibleContentVideo(activeVideo)) return activeVideo;
        activeVideo = findPrimaryVideoElement();
        return activeVideo;
      },
      getPlayerElement() {
        const v =
          activeVideo && isEligibleContentVideo(activeVideo)
            ? activeVideo
            : findPrimaryVideoElement();
        activeVideo = v;
        return resolveOverlayContainer(v);
      },
      getBottomSafeOffsetPx: (_player, positionY) => (positionY < 16 ? 34 : 0),
      onUserToggle(enabled) {
        optedIn = enabled;
      },
    },
    toOptInSettings(initialSettings),
    '',
    document.title || '',
  );

  const handleMediaPlay = (event: Event) => {
    const target = event.target;
    if (!(target instanceof HTMLVideoElement)) return;
    if (!isEligibleContentVideo(target)) return;
    if (activeVideo && activeVideo !== target) {
      activeVideo = target;
      engine.resetVideo('', document.title || '');
    } else {
      activeVideo = target;
    }
    engine.ensureMounted();
  };

  document.addEventListener('play', handleMediaPlay, true);

  return {
    updateSettings(next) {
      engine.updateSettings(toOptInSettings(next));
    },
    toggleSidebar: () => engine.toggleSidebar(),
    async toggleLiveAsr() {
      activeVideo = findPrimaryVideoElement();
      if (!activeVideo) {
        return { ok: false, active: false, reason: 'no-video' as const };
      }
      optedIn = true;
      engine.ensureMounted();
      return engine.toggleLiveAsr();
    },
    getLiveAsrStatus() {
      const v = findPrimaryVideoElement();
      const base = engine.getLiveAsrStatus();
      return { ...base, hasVideo: Boolean(v) };
    },
    ingestExternalAsrCue(cue) {
      activeVideo = findPrimaryVideoElement();
      if (!activeVideo) return;
      optedIn = true;
      engine.ingestExternalAsrCue(cue);
    },
    setTabAsrActive(active, error) {
      activeVideo = findPrimaryVideoElement();
      if (active) optedIn = true;
      engine.setTabAsrActive(active, error);
    },
    destroy() {
      document.removeEventListener('play', handleMediaPlay, true);
      engine.destroy();
    },
  };
}
