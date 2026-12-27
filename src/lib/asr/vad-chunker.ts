/**
 * Energy-based Voice Activity Detection (VAD) chunker for streaming video speech-to-text.
 *
 * - Skips pure silence so paused/silent video segments send zero API requests.
 * - Splits naturally at speech pauses (>= 360ms silence once >= 2.0s of audio is buffered).
 * - Hard-caps chunks at `maxChunkMs` (default 5600ms) with a tiny tail carry-over so words spoken
 *   across a boundary are not clipped.
 */
import { ASR_TARGET_SAMPLE_RATE, computeRmsEnergy } from '@/lib/asr/wav';

export interface EmittedAudioChunk {
  samples: Float32Array;
  startMs: number;
  endMs: number;
}

export interface VadChunkerOptions {
  sampleRate?: number;
  speechRmsThreshold?: number;
  minSpeechChunkMs?: number;
  pauseSplitMs?: number;
  maxChunkMs?: number;
  minActiveSpeechMs?: number;
  overlapCarryMs?: number;
}

export class AsrVadChunker {
  private readonly sampleRate: number;
  private readonly speechRmsThreshold: number;
  private readonly minSpeechChunkMs: number;
  private readonly pauseSplitMs: number;
  private readonly maxChunkMs: number;
  private readonly minActiveSpeechMs: number;
  private readonly overlapCarrySamples: number;

  private chunks: Float32Array[] = [];
  private totalSamples = 0;
  private activeSpeechSamples = 0;
  private trailingSilenceSamples = 0;
  private chunkStartMs: number | null = null;
  private lastEndMs = 0;

  constructor(opts: VadChunkerOptions = {}) {
    this.sampleRate = opts.sampleRate ?? ASR_TARGET_SAMPLE_RATE;
    this.speechRmsThreshold = opts.speechRmsThreshold ?? 0.0075;
    this.minSpeechChunkMs = opts.minSpeechChunkMs ?? 2000;
    this.pauseSplitMs = opts.pauseSplitMs ?? 360;
    this.maxChunkMs = opts.maxChunkMs ?? 5600;
    this.minActiveSpeechMs = opts.minActiveSpeechMs ?? 320;
    this.overlapCarrySamples = Math.round(
      ((opts.overlapCarryMs ?? 180) / 1000) * this.sampleRate,
    );
  }

  reset(): void {
    this.chunks = [];
    this.totalSamples = 0;
    this.activeSpeechSamples = 0;
    this.trailingSilenceSamples = 0;
    this.chunkStartMs = null;
    this.lastEndMs = 0;
  }

  /**
   * Push 16 kHz mono PCM samples ending at `mediaTimeMs` (video `currentTime * 1000`).
   * Returns an emitted speech chunk when a natural pause or max duration boundary is reached.
   */
  push(samples: Float32Array, mediaTimeMs: number): EmittedAudioChunk | null {
    if (samples.length === 0) return null;
    const frameDurationMs = (samples.length / this.sampleRate) * 1000;
    const frameStartMs = Math.max(0, Math.round(mediaTimeMs - frameDurationMs));

    // Detect timeline jump / seek backward or > 2.5s forward
    if (
      this.chunkStartMs !== null &&
      (mediaTimeMs < this.lastEndMs - 500 || frameStartMs > this.lastEndMs + 2500)
    ) {
      this.reset();
    }

    const rms = computeRmsEnergy(samples);
    const isSpeech = rms >= this.speechRmsThreshold;

    // Ignore leading silence before any speech starts
    if (this.chunkStartMs === null && !isSpeech) {
      this.lastEndMs = Math.max(0, Math.round(mediaTimeMs));
      return null;
    }

    if (this.chunkStartMs === null) {
      this.chunkStartMs = frameStartMs;
    }

    const copy = new Float32Array(samples.length);
    copy.set(samples);
    this.chunks.push(copy);
    this.totalSamples += copy.length;
    this.lastEndMs = Math.max(this.chunkStartMs + 100, Math.round(mediaTimeMs));

    if (isSpeech) {
      this.activeSpeechSamples += copy.length;
      this.trailingSilenceSamples = 0;
    } else {
      this.trailingSilenceSamples += copy.length;
    }

    const bufferedMs = (this.totalSamples / this.sampleRate) * 1000;
    const silenceMs = (this.trailingSilenceSamples / this.sampleRate) * 1000;

    if (bufferedMs >= this.minSpeechChunkMs && silenceMs >= this.pauseSplitMs) {
      return this.emit(false);
    }

    if (bufferedMs >= this.maxChunkMs) {
      return this.emit(true);
    }

    return null;
  }

  /** Flush any remaining buffered speech (e.g. on pause or stop). */
  flush(): EmittedAudioChunk | null {
    if (this.totalSamples === 0 || this.chunkStartMs === null) {
      this.reset();
      return null;
    }
    return this.emit(false);
  }

  private emit(withCarryOver: boolean): EmittedAudioChunk | null {
    const activeMs = (this.activeSpeechSamples / this.sampleRate) * 1000;
    const startMs = this.chunkStartMs ?? 0;
    const endMs = Math.max(startMs + 300, this.lastEndMs);

    if (activeMs < this.minActiveSpeechMs || this.totalSamples === 0) {
      this.reset();
      return null;
    }

    const merged = new Float32Array(this.totalSamples);
    let offset = 0;
    for (const part of this.chunks) {
      merged.set(part, offset);
      offset += part.length;
    }

    if (withCarryOver && this.overlapCarrySamples > 0 && merged.length > this.overlapCarrySamples) {
      const carry = merged.slice(merged.length - this.overlapCarrySamples);
      const carryMs = Math.round((carry.length / this.sampleRate) * 1000);
      this.chunks = [carry];
      this.totalSamples = carry.length;
      this.activeSpeechSamples = computeRmsEnergy(carry) >= this.speechRmsThreshold ? carry.length : 0;
      this.trailingSilenceSamples = 0;
      this.chunkStartMs = Math.max(0, endMs - carryMs);
    } else {
      this.reset();
    }

    return { samples: merged, startMs, endMs };
  }
}
