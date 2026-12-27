import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildTranscriptionsUrl,
  cleanAsrTranscript,
  resolveAsrConfig,
  transcribeAudioWav,
} from '@/lib/asr/client';
import { AsrVadChunker } from '@/lib/asr/vad-chunker';
import {
  base64ToUint8,
  downsampleToMono16k,
  encodeMonoPcm16Wav,
  uint8ToBase64,
} from '@/lib/asr/wav';
import { createDefaultSettings } from '@/lib/settings/defaults';
import { bindSecrets, hydrateSettings } from '@/lib/settings/secrets';
import { stripSecretsFromSettings } from '@/lib/settings/storage';
import type { ProviderProfile, UserSettings } from '@/types';

describe('ASR WAV encoder & VAD chunker', () => {
  it('downsamples to 16 kHz and encodes valid RIFF/WAVE 16-bit mono PCM', () => {
    const input48k = new Float32Array(4800).fill(0.25);
    const mono16k = downsampleToMono16k(input48k, 48_000, 16_000);
    expect(mono16k.length).toBe(1600);

    const wav = encodeMonoPcm16Wav(mono16k, 16_000);
    expect(wav.byteLength).toBe(44 + 1600 * 2);
    const header = String.fromCharCode(...wav.subarray(0, 4), ...wav.subarray(8, 12));
    expect(header).toBe('RIFFWAVE');

    const b64 = uint8ToBase64(wav);
    const decoded = base64ToUint8(b64);
    expect(decoded.byteLength).toBe(wav.byteLength);
    expect(Array.from(decoded.subarray(0, 12))).toEqual(Array.from(wav.subarray(0, 12)));
  });

  it('skips pure silence and splits speech chunks cleanly on pause or max duration', () => {
    const vad = new AsrVadChunker({
      sampleRate: 16_000,
      speechRmsThreshold: 0.01,
      minSpeechChunkMs: 1000,
      pauseSplitMs: 300,
      maxChunkMs: 3000,
      minActiveSpeechMs: 250,
    });

    const silence200ms = new Float32Array(3200).fill(0);
    const speech500ms = new Float32Array(8000).fill(0.12);

    // Pure silence emits nothing
    expect(vad.push(silence200ms, 200)).toBeNull();
    expect(vad.push(silence200ms, 400)).toBeNull();
    expect(vad.flush()).toBeNull();

    // 1.0s speech + 0.4s silence triggers pause split
    expect(vad.push(speech500ms, 900)).toBeNull();
    expect(vad.push(speech500ms, 1400)).toBeNull();
    expect(vad.push(silence200ms, 1600)).toBeNull();
    const emitted = vad.push(silence200ms, 1800);
    expect(emitted).not.toBeNull();
    expect(emitted!.startMs).toBe(400);
    expect(emitted!.endMs).toBe(1800);
    expect(emitted!.samples.length).toBe(8000 * 2 + 3200 * 2);
  });
});

describe('ASR provider resolution, OpenRouter audio, & secret isolation', () => {
  const origFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = origFetch;
  });

  it('cleans SenseVoice tags and filters Whisper silence hallucinations', () => {
    expect(cleanAsrTranscript('<|zh|><|NEUTRAL|><|Speech|> 今天我们来聊聊多模态架构 ')).toBe(
      '今天我们来聊聊多模态架构',
    );
    expect(cleanAsrTranscript('[BLANK_AUDIO]')).toBe('');
    expect(cleanAsrTranscript('Thank you.')).toBe('');
    expect(cleanAsrTranscript('字幕由 Amara.org 社区提供')).toBe('');
    expect(cleanAsrTranscript('Welcome to Coding2Anything!')).toBe('Welcome to Coding2Anything!');
  });

  it('auto-follows OpenRouter, Gemini, SiliconFlow, and returns null for text-only DeepSeek', () => {
    const base = createDefaultSettings();
    const dsOnly: ProviderProfile = {
      id: 'ds',
      name: 'DeepSeek',
      apiFormat: 'openai',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-ds',
      hasApiKey: true,
      model: 'deepseek-chat',
    };
    expect(
      resolveAsrConfig({ ...base, activeProfileId: 'ds', profiles: [dsOnly] }),
    ).toBeNull();

    const orProfile: ProviderProfile = {
      id: 'or',
      name: 'OpenRouter',
      apiFormat: 'openai',
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: 'sk-or-key',
      hasApiKey: true,
      model: 'deepseek/deepseek-v3.2',
    };
    const resolvedOr = resolveAsrConfig({
      ...base,
      activeProfileId: 'or',
      profiles: [orProfile],
    });
    expect(resolvedOr).not.toBeNull();
    expect(resolvedOr!.isOpenRouter).toBe(true);
    expect(resolvedOr!.profile.model).toBe('openai/whisper-large-v3-turbo');
    expect(resolvedOr!.protocol).toBe('transcriptions');

    // Explicit OpenRouter ASR preset reuses existing OpenRouter profile key when asr.apiKey is empty
    const explicitOr: UserSettings = {
      ...base,
      activeProfileId: 'ds',
      profiles: [dsOnly, orProfile],
      asr: {
        provider: 'openrouter',
        baseUrl: 'https://openrouter.ai/api/v1',
        apiKey: '',
        model: 'openai/whisper-large-v3-turbo',
        protocol: 'auto',
        authMode: 'bearer',
        sourceLang: 'en',
      },
    };
    const resolvedExplicitOr = resolveAsrConfig(explicitOr);
    expect(resolvedExplicitOr?.profile.apiKey).toBe('sk-or-key');
    expect(buildTranscriptionsUrl('https://openrouter.ai/api/v1')).toBe(
      'https://openrouter.ai/api/v1/audio/transcriptions',
    );
  });

  it('calls OpenRouter /audio/transcriptions and falls back to Gemini chat input_audio on 404', async () => {
    const calls: Array<{ url: string; body: string }> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: String(init?.body ?? '') });
      if (url.endsWith('/audio/transcriptions')) {
        return new Response('model unavailable', { status: 404 });
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Hello from OpenRouter audio fallback.' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const base = createDefaultSettings();
    const settings: UserSettings = {
      ...base,
      asr: {
        provider: 'openrouter',
        baseUrl: 'https://openrouter.ai/api/v1',
        apiKey: 'sk-or-test',
        hasApiKey: true,
        model: 'openai/whisper-large-v3-turbo',
        protocol: 'auto',
        authMode: 'bearer',
        sourceLang: 'en',
      },
    };

    const wavB64 = uint8ToBase64(encodeMonoPcm16Wav(new Float32Array(1600)));
    const out = await transcribeAudioWav({
      wavBase64: wavB64,
      settings,
      promptHint: 'Previous line',
      signal: new AbortController().signal,
    });

    expect(calls).toHaveLength(2);
    expect(calls[0].url).toBe('https://openrouter.ai/api/v1/audio/transcriptions');
    expect(calls[1].url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(JSON.parse(calls[1].body).model).toBe('google/gemini-2.5-flash');
    expect(out.text).toBe('Hello from OpenRouter audio fallback.');
  });

  it('isolates __asr__ secret by endpoint origin and strips plaintext before storage', () => {
    const base = createDefaultSettings();
    const withKey: UserSettings = {
      ...base,
      asr: {
        ...base.asr,
        provider: 'siliconflow',
        baseUrl: 'https://api.siliconflow.cn/v1',
        apiKey: 'sk-sf-secret',
      },
    };

    const { redacted, hadInlineSecrets } = stripSecretsFromSettings(withKey);
    expect(hadInlineSecrets).toBe(true);
    expect(redacted.asr.apiKey).toBe('');
    expect(redacted.asr.hasApiKey).toBe(true);

    const secrets = bindSecrets(withKey.profiles, {}, withKey.asr);
    const hydrated = hydrateSettings(redacted, secrets);
    expect(hydrated.asr.apiKey).toBe('sk-sf-secret');

    // Changing ASR baseUrl origin refuses to leak SiliconFlow key to another domain
    const movedOrigin = hydrateSettings(
      {
        ...redacted,
        asr: { ...redacted.asr, baseUrl: 'https://evil.example.com/v1' },
      },
      secrets,
    );
    expect(movedOrigin.asr.apiKey).toBe('');
  });
});
