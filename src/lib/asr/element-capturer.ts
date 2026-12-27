/**
 * Zero-permission in-frame `<video>` audio capturer using `HTMLMediaElement.captureStream()`
 * (and `mozCaptureStream()` on Firefox).
 *
 * - Taps a cloned `MediaStream` without hijacking `<video>` speaker playback.
 * - Routes `ScriptProcessorNode` into a `0`-gain sink so `onaudioprocess` fires reliably in
 *   Chromium without producing double-audio echo.
 * - Emits compact 16 kHz mono 16-bit PCM WAV base64 speech chunks via `AsrVadChunker`.
 */
import { AsrVadChunker } from '@/lib/asr/vad-chunker';
import {
  ASR_TARGET_SAMPLE_RATE,
  downsampleToMono16k,
  encodeMonoPcm16Wav,
  uint8ToBase64,
} from '@/lib/asr/wav';

export interface CapturedSpeechWavChunk {
  wavBase64: string;
  startMs: number;
  endMs: number;
}

export type ElementCaptureStartResult =
  | { ok: true }
  | { ok: false; reason: 'unsupported' | 'cross-origin' | 'no-audio' };

export interface ElementAudioCapturer {
  start(video: HTMLVideoElement): Promise<ElementCaptureStartResult>;
  stop(): void;
  isActive(): boolean;
}

type CapturableMediaElement = HTMLVideoElement & {
  captureStream?: () => MediaStream;
  mozCaptureStream?: () => MediaStream;
};

export function createElementAudioCapturer(callbacks: {
  isBlocked?: () => boolean;
  onChunk: (chunk: CapturedSpeechWavChunk) => void;
  onStop?: () => void;
}): ElementAudioCapturer {
  let active = false;
  let audioCtx: AudioContext | null = null;
  let sourceNode: MediaStreamAudioSourceNode | null = null;
  let processorNode: ScriptProcessorNode | null = null;
  let zeroGainNode: GainNode | null = null;
  let capturedStream: MediaStream | null = null;
  let boundVideo: HTMLVideoElement | null = null;
  const vad = new AsrVadChunker();

  const emitChunk = (samples: Float32Array, startMs: number, endMs: number) => {
    const wavBytes = encodeMonoPcm16Wav(samples, ASR_TARGET_SAMPLE_RATE);
    const wavBase64 = uint8ToBase64(wavBytes);
    callbacks.onChunk({ wavBase64, startMs, endMs });
  };

  const handlePauseOrSeek = () => {
    if (!active) return;
    const flushed = vad.flush();
    if (flushed) emitChunk(flushed.samples, flushed.startMs, flushed.endMs);
  };

  const cleanup = (notify = true) => {
    const wasActive = active;
    active = false;
    if (boundVideo) {
      boundVideo.removeEventListener('pause', handlePauseOrSeek);
      boundVideo.removeEventListener('ended', handlePauseOrSeek);
      boundVideo.removeEventListener('seeking', handlePauseOrSeek);
      boundVideo = null;
    }
    const flushed = vad.flush();
    if (wasActive && flushed) {
      emitChunk(flushed.samples, flushed.startMs, flushed.endMs);
    }
    vad.reset();
    try {
      processorNode?.disconnect();
      sourceNode?.disconnect();
      zeroGainNode?.disconnect();
    } catch {
      // ignore
    }
    processorNode = null;
    sourceNode = null;
    zeroGainNode = null;
    if (capturedStream) {
      for (const track of capturedStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      capturedStream = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    if (wasActive && notify) callbacks.onStop?.();
  };

  return {
    isActive: () => active,
    stop: () => cleanup(true),
    async start(video: HTMLVideoElement): Promise<ElementCaptureStartResult> {
      cleanup(false);
      const media = video as CapturableMediaElement;
      const captureFn =
        typeof media.captureStream === 'function'
          ? media.captureStream.bind(media)
          : typeof media.mozCaptureStream === 'function'
            ? media.mozCaptureStream.bind(media)
            : null;
      const AudioCtx =
        globalThis.AudioContext ??
        (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!captureFn || !AudioCtx) {
        return { ok: false, reason: 'unsupported' };
      }

      let rawStream: MediaStream;
      try {
        rawStream = captureFn();
      } catch (err) {
        const name = err instanceof DOMException ? err.name : '';
        const msg = err instanceof Error ? err.message : String(err);
        if (name === 'SecurityError' || /cross-origin|tainted|security/i.test(msg)) {
          return { ok: false, reason: 'cross-origin' };
        }
        return { ok: false, reason: 'unsupported' };
      }

      // If video is currently paused before tracks attach, audioTracks may populate once playing;
      // check existing tracks when readyState >= 2.
      const audioTracks = rawStream.getAudioTracks();
      if (audioTracks.length === 0 && video.readyState >= 2 && !video.paused) {
        return { ok: false, reason: 'no-audio' };
      }

      try {
        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => {});
        }
        const audioOnlyStream =
          audioTracks.length > 0 ? new MediaStream(audioTracks) : rawStream;
        const src = ctx.createMediaStreamSource(audioOnlyStream);
        const proc = ctx.createScriptProcessor(4096, 1, 1);
        const zeroGain = ctx.createGain();
        zeroGain.gain.value = 0;

        proc.onaudioprocess = (ev) => {
          if (!active || !boundVideo) return;
          if (boundVideo.paused || boundVideo.ended || callbacks.isBlocked?.()) return;
          const input = ev.inputBuffer.getChannelData(0);
          const mono16k = downsampleToMono16k(
            input,
            ev.inputBuffer.sampleRate || ctx.sampleRate,
            ASR_TARGET_SAMPLE_RATE,
          );
          const mediaMs = boundVideo.currentTime * 1000;
          const chunk = vad.push(mono16k, mediaMs);
          if (chunk) {
            emitChunk(chunk.samples, chunk.startMs, chunk.endMs);
          }
        };

        src.connect(proc);
        proc.connect(zeroGain);
        zeroGain.connect(ctx.destination);

        audioCtx = ctx;
        sourceNode = src;
        processorNode = proc;
        zeroGainNode = zeroGain;
        capturedStream = rawStream;
        boundVideo = video;
        active = true;

        video.addEventListener('pause', handlePauseOrSeek);
        video.addEventListener('ended', handlePauseOrSeek);
        video.addEventListener('seeking', handlePauseOrSeek);
        return { ok: true };
      } catch (err) {
        cleanup(false);
        const msg = err instanceof Error ? err.message : String(err);
        if (/cross-origin|security/i.test(msg)) {
          return { ok: false, reason: 'cross-origin' };
        }
        return { ok: false, reason: 'unsupported' };
      }
    },
  };
}
