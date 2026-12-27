import { AsrVadChunker } from '@/lib/asr/vad-chunker';
import {
  ASR_TARGET_SAMPLE_RATE,
  downsampleToMono16k,
  encodeMonoPcm16Wav,
  uint8ToBase64,
} from '@/lib/asr/wav';
import { OFFSCREEN_TRANSLATE, createChromeAiTranslator } from '@/lib/free-engines/chrome-offline';
import { t } from '@/lib/i18n';
import { TARGET_LANGUAGE_IDS, type TargetLanguage } from '@/types';

const translateTexts = createChromeAiTranslator();

export const OFFSCREEN_START_TAB_ASR = 'OFFSCREEN_START_TAB_ASR';
export const OFFSCREEN_STOP_TAB_ASR = 'OFFSCREEN_STOP_TAB_ASR';

interface ActiveTabCaptureSession {
  tabId: number;
  stream: MediaStream;
  audioCtx: AudioContext;
  startedAt: number;
  stop: () => void;
}

let activeSession: ActiveTabCaptureSession | null = null;

function stopActiveTabSession(notifyBackground = false): void {
  const prev = activeSession;
  if (!prev) return;
  activeSession = null;
  prev.stop();
  if (notifyBackground) {
    chrome.runtime
      .sendMessage({
        type: 'OFFSCREEN_TAB_ASR_STOPPED',
        tabId: prev.tabId,
      })
      .catch(() => {});
  }
}

async function startTabCaptureSession(tabId: number, streamId: string): Promise<void> {
  stopActiveTabSession(false);

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      mandatory: {
        chromeMediaSource: 'tab',
        chromeMediaSourceId: streamId,
      },
    },
    video: false,
  } as unknown as MediaStreamConstraints);

  const audioCtx = new AudioContext();
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume().catch(() => {});
  }

  const source = audioCtx.createMediaStreamSource(stream);
  // Critical: route captured tab audio back to speakers so chrome.tabCapture does not mute the user's video!
  source.connect(audioCtx.destination);

  const processor = audioCtx.createScriptProcessor(4096, 1, 1);
  const zeroGain = audioCtx.createGain();
  zeroGain.gain.value = 0;
  source.connect(processor);
  processor.connect(zeroGain);
  zeroGain.connect(audioCtx.destination);

  const vad = new AsrVadChunker();
  const startedAt = Date.now();
  let stopped = false;

  const sendChunk = (samples: Float32Array, startMs: number, endMs: number) => {
    const wavBase64 = uint8ToBase64(encodeMonoPcm16Wav(samples, ASR_TARGET_SAMPLE_RATE));
    chrome.runtime
      .sendMessage({
        type: 'OFFSCREEN_TAB_AUDIO_CHUNK',
        tabId,
        wavBase64,
        startMs,
        endMs,
      })
      .catch(() => {});
  };

  processor.onaudioprocess = (ev) => {
    if (stopped) return;
    const mono16k = downsampleToMono16k(
      ev.inputBuffer.getChannelData(0),
      ev.inputBuffer.sampleRate || audioCtx.sampleRate,
      ASR_TARGET_SAMPLE_RATE,
    );
    const elapsedMs = Date.now() - startedAt;
    const chunk = vad.push(mono16k, elapsedMs);
    if (chunk) sendChunk(chunk.samples, chunk.startMs, chunk.endMs);
  };

  const cleanup = () => {
    if (stopped) return;
    stopped = true;
    const flushed = vad.flush();
    if (flushed) sendChunk(flushed.samples, flushed.startMs, flushed.endMs);
    vad.reset();
    try {
      processor.disconnect();
      zeroGain.disconnect();
      source.disconnect();
    } catch {
      // ignore
    }
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        // ignore
      }
    }
    audioCtx.close().catch(() => {});
  };

  for (const track of stream.getAudioTracks()) {
    track.addEventListener('ended', () => stopActiveTabSession(true), { once: true });
  }

  activeSession = {
    tabId,
    stream,
    audioCtx,
    startedAt,
    stop: cleanup,
  };
}

chrome.runtime.onMessage.addListener((raw: unknown, sender, sendResponse) => {
  const msg = raw as {
    target?: string;
    type?: string;
    texts?: unknown;
    targetLang?: unknown;
    tabId?: unknown;
    streamId?: unknown;
  };
  if (msg?.target !== 'offscreen') return false;

  const extRoot = chrome.runtime.getURL('');
  if (
    sender.id !== chrome.runtime.id ||
    sender.tab ||
    (typeof sender.url === 'string' && !sender.url.startsWith(extRoot))
  ) {
    sendResponse({ ok: false, error: t('error.unauthorized') });
    return false;
  }

  if (msg.type === OFFSCREEN_TRANSLATE) {
    const texts = Array.isArray(msg.texts)
      ? msg.texts.filter((x): x is string => typeof x === 'string').slice(0, 80)
      : [];
    const targetLang: TargetLanguage =
      typeof msg.targetLang === 'string' &&
      (TARGET_LANGUAGE_IDS as readonly string[]).includes(msg.targetLang)
        ? (msg.targetLang as TargetLanguage)
        : 'zh-CN';

    translateTexts(texts, targetLang)
      .then((results) => sendResponse({ ok: true, results }))
      .catch((err) =>
        sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }),
      );
    return true;
  }

  if (msg.type === OFFSCREEN_START_TAB_ASR) {
    const tabId = Number(msg.tabId);
    const streamId = typeof msg.streamId === 'string' ? msg.streamId.trim() : '';
    if (!Number.isFinite(tabId) || tabId <= 0 || !streamId) {
      sendResponse({ ok: false, error: 'Invalid tab streamId' });
      return false;
    }
    startTabCaptureSession(tabId, streamId)
      .then(() => sendResponse({ ok: true }))
      .catch((err) =>
        sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }),
      );
    return true;
  }

  if (msg.type === OFFSCREEN_STOP_TAB_ASR) {
    const reqTabId = msg.tabId !== undefined ? Number(msg.tabId) : null;
    if (reqTabId === null || activeSession?.tabId === reqTabId) {
      stopActiveTabSession(false);
    }
    sendResponse({ ok: true });
    return false;
  }

  return false;
});
