/**
 * Multi-provider Speech-to-Text (ASR) client supporting:
 * 1. OpenAI-compatible `POST /v1/audio/transcriptions` (multipart WAV for SiliconFlow SenseVoice,
 *    Groq Whisper, OpenAI, local whisper.cpp; JSON `input_audio` for OpenRouter `/audio/transcriptions`).
 * 2. OpenRouter / OpenAI multimodal `POST /v1/chat/completions` with `input_audio` (with automatic
 *    OpenRouter fallback from `/audio/transcriptions` to `google/gemini-2.5-flash` if needed).
 * 3. Google Gemini `POST /v1beta/models/{model}:generateContent` with `inlineData` (`audio/wav`).
 */
import { base64ToUint8 } from '@/lib/asr/wav';
import { SafeUserError, throwIfAborted } from '@/lib/http';
import { t } from '@/lib/i18n';
import {
  assertSafeKeyTransport,
  buildChatCompletionsUrl,
  buildGeminiGenerateUrl,
  buildProviderHeaders,
  endpointOrigin,
  isLoopbackUrl,
  parseHttpUrl,
} from '@/lib/llm/transport';
import { getActiveProfile } from '@/lib/settings/storage';
import { hasApiKey, isProfileReady } from '@/lib/translation/engine';
import type {
  AsrProtocol,
  AsrSourceLang,
  ProviderProfile,
  UserSettings,
} from '@/types';

const ASR_TIMEOUT_MS = 25_000;

const HALLUCINATION_PATTERNS: ReadonlyArray<RegExp> = [
  /^\[?(?:blank_audio|music|applause|laughter|silence|noise|inaudible)\]?$/i,
  /^\((?:music|applause|laughter|silence|inaudible)\)$/i,
  /^(?:thank you\.?|thanks for watching\.?|please subscribe\.?|subtitles by .*|amara\.org.*)$/i,
  /^(?:字幕由.*|感谢观看.*|谢谢观看.*|请订阅.*|优优独播剧场.*)$/i,
];

export function cleanAsrTranscript(raw: string): string {
  const text = raw
    .replace(/<\|[^|>]+?\|>/g, ' ') // Strip SenseVoice emotion/event tags like <|zh|><|NEUTRAL|><|Speech|>
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return '';
  if (/^[\p{P}\p{S}\s]+$/u.test(text)) return '';
  for (const pat of HALLUCINATION_PATTERNS) {
    if (pat.test(text)) return '';
  }
  return text;
}

export interface ResolvedAsrConfig {
  label: string;
  profile: ProviderProfile;
  protocol: Exclude<AsrProtocol, 'auto'>;
  isOpenRouter: boolean;
  sourceLang: AsrSourceLang;
}

function isOpenRouterOrigin(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === 'openrouter.ai' || host.endsWith('.openrouter.ai');
  } catch {
    return false;
  }
}

function inferProtocolForModel(
  baseUrl: string,
  model: string,
  explicit: AsrProtocol,
  apiFormat?: ProviderProfile['apiFormat'],
): Exclude<AsrProtocol, 'auto'> {
  if (explicit !== 'auto') return explicit;
  if (apiFormat === 'gemini' || /generativelanguage\.googleapis\.com/i.test(baseUrl)) {
    return 'gemini';
  }
  const lower = model.trim().toLowerCase();
  if (
    isOpenRouterOrigin(baseUrl) &&
    !/(?:whisper|scribe|voxtral|transcribe|sensevoice)/i.test(lower)
  ) {
    return 'chat-audio';
  }
  if (/(?:gpt-(?:4o-)?audio|gemini-)/i.test(lower)) {
    return 'chat-audio';
  }
  return 'transcriptions';
}

function deriveAsrFromLlmProfile(
  profile: ProviderProfile,
  sourceLang: AsrSourceLang,
): ResolvedAsrConfig | null {
  if (!isProfileReady(profile)) return null;
  const url = profile.baseUrl.trim();
  const host = (() => {
    try {
      return new URL(url).hostname.toLowerCase();
    } catch {
      return '';
    }
  })();
  if (!host) return null;

  if (host === 'openrouter.ai' || host.endsWith('.openrouter.ai')) {
    const lowerModel = profile.model.trim().toLowerCase();
    const isAudioCapableChat = /(?:gemini-2|gemini-3|gpt-(?:4o-)?audio|voxtral)/i.test(lowerModel);
    const asrModel = isAudioCapableChat ? profile.model.trim() : 'openai/whisper-large-v3-turbo';
    const protocol = isAudioCapableChat ? 'chat-audio' : 'transcriptions';
    return {
      label: `OpenRouter · ${asrModel}`,
      profile: { ...profile, model: asrModel, apiFormat: 'openai' },
      protocol,
      isOpenRouter: true,
      sourceLang,
    };
  }

  if (profile.apiFormat === 'gemini' || host.endsWith('googleapis.com')) {
    const model = profile.model.trim() || 'gemini-2.5-flash';
    return {
      label: `${profile.name || 'Gemini'} · ${model}`,
      profile: { ...profile, model, apiFormat: 'gemini' },
      protocol: 'gemini',
      isOpenRouter: false,
      sourceLang,
    };
  }

  if (host.endsWith('siliconflow.cn')) {
    const model = 'FunAudioLLM/SenseVoiceSmall';
    return {
      label: `${profile.name || 'SiliconFlow'} · SenseVoiceSmall`,
      profile: { ...profile, model, apiFormat: 'openai' },
      protocol: 'transcriptions',
      isOpenRouter: false,
      sourceLang,
    };
  }

  if (host.endsWith('groq.com')) {
    const model = 'whisper-large-v3-turbo';
    return {
      label: `${profile.name || 'Groq'} · ${model}`,
      profile: { ...profile, model, apiFormat: 'openai' },
      protocol: 'transcriptions',
      isOpenRouter: false,
      sourceLang,
    };
  }

  if (host === 'api.openai.com' || host.endsWith('.openai.com')) {
    const model = 'gpt-4o-mini-transcribe';
    return {
      label: `${profile.name || 'OpenAI'} · ${model}`,
      profile: { ...profile, model, apiFormat: 'openai' },
      protocol: 'transcriptions',
      isOpenRouter: false,
      sourceLang,
    };
  }

  if (isLoopbackUrl(url) && /whisper|speaches|asr|stt/i.test(`${url} ${profile.model}`)) {
    return {
      label: `${profile.name || 'Local Whisper'} · ${profile.model}`,
      profile: { ...profile, apiFormat: 'openai' },
      protocol: 'transcriptions',
      isOpenRouter: false,
      sourceLang,
    };
  }

  return null;
}

/**
 * Resolve the effective ASR configuration, reusing matching-origin keys from `settings.profiles`
 * whenever the user has not entered a separate ASR key.
 */
export function resolveAsrConfig(settings: UserSettings): ResolvedAsrConfig | null {
  const { asr } = settings;
  const sourceLang = asr.sourceLang ?? 'auto';

  if (asr.provider === 'follow') {
    const active = getActiveProfile(settings);
    if (active) {
      const fromActive = deriveAsrFromLlmProfile(active, sourceLang);
      if (fromActive) return fromActive;
    }
    for (const candidate of settings.profiles) {
      const derived = deriveAsrFromLlmProfile(candidate, sourceLang);
      if (derived) return derived;
    }
    return null;
  }

  const baseUrl = asr.baseUrl.trim();
  const model = asr.model.trim();
  if (!baseUrl || !model) return null;

  const targetOrigin = endpointOrigin(baseUrl);
  if (!targetOrigin) return null;

  let apiKey = asr.apiKey.trim();
  let hasKeyFlag = Boolean(apiKey || asr.hasApiKey);

  // Automatically reuse an existing profile key with the exact same origin (e.g. OpenRouter / Gemini / OpenAI)
  if (!hasKeyFlag && asr.authMode !== 'none' && !isLoopbackUrl(baseUrl)) {
    const matching = settings.profiles.find(
      (p) => endpointOrigin(p.baseUrl) === targetOrigin && hasApiKey(p),
    );
    if (matching) {
      apiKey = matching.apiKey.trim();
      hasKeyFlag = true;
    }
  }

  const requiresKey = asr.authMode !== 'none' && !isLoopbackUrl(baseUrl);
  if (requiresKey && !hasKeyFlag) return null;

  const isGemini = asr.provider === 'gemini' || asr.protocol === 'gemini';
  const syntheticProfile: ProviderProfile = {
    id: '__asr__',
    name: asr.provider.toUpperCase(),
    apiFormat: isGemini ? 'gemini' : 'openai',
    baseUrl,
    apiKey,
    hasApiKey: hasKeyFlag || undefined,
    model,
    authMode: asr.authMode,
  };

  const protocol = inferProtocolForModel(
    baseUrl,
    model,
    asr.protocol,
    syntheticProfile.apiFormat,
  );
  const isOpenRouter = isOpenRouterOrigin(baseUrl);

  return {
    label: `${isOpenRouter ? 'OpenRouter' : asr.provider} · ${model}`,
    profile: syntheticProfile,
    protocol,
    isOpenRouter,
    sourceLang,
  };
}

export function buildTranscriptionsUrl(rawBaseUrl: string): string {
  const parsed = parseHttpUrl(rawBaseUrl);
  const path = parsed.pathname
    .replace(/\/+$/, '')
    .replace(/\/chat\/completions$/i, '');
  if (path.endsWith('/audio/transcriptions')) {
    parsed.pathname = path;
  } else if (path === '' || path === '/') {
    parsed.pathname = '/v1/audio/transcriptions';
  } else {
    parsed.pathname = `${path}/audio/transcriptions`;
  }
  return parsed.toString();
}

function buildTranscriptionInstruction(sourceLang: AsrSourceLang, promptHint?: string): string {
  const langNote =
    sourceLang && sourceLang !== 'auto'
      ? `The spoken language is primarily "${sourceLang}". `
      : '';
  const contextNote = promptHint?.trim()
    ? `Preceding transcript context (do NOT repeat it, only transcribe new speech): "${promptHint.trim().slice(-160)}". `
    : '';
  return `${langNote}${contextNote}Transcribe the speech in this audio clip verbatim with natural punctuation. Output ONLY the spoken words—no timestamps, no commentary, no markdown. If there is no intelligible speech, output nothing.`;
}

function createLinkedSignal(parent: AbortSignal, timeoutMs = ASR_TIMEOUT_MS) {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort(parent.reason);
  if (parent.aborted) controller.abort(parent.reason);
  else parent.addEventListener('abort', onParentAbort, { once: true });
  const timer = globalThis.setTimeout(() => controller.abort(new Error('ASR timeout')), timeoutMs);
  return {
    signal: controller.signal,
    cleanup() {
      globalThis.clearTimeout(timer);
      parent.removeEventListener('abort', onParentAbort);
    },
  };
}

async function callTranscriptionsEndpoint(
  cfg: ResolvedAsrConfig,
  wavBase64: string,
  promptHint: string | undefined,
  signal: AbortSignal,
): Promise<string> {
  const url = buildTranscriptionsUrl(cfg.profile.baseUrl);
  assertSafeKeyTransport(url, Boolean(cfg.profile.apiKey.trim()));
  const headers = buildProviderHeaders(cfg.profile, url);

  if (cfg.isOpenRouter) {
    // OpenRouter `/api/v1/audio/transcriptions` accepts clean JSON with base64 `input_audio`
    const body: Record<string, unknown> = {
      model: cfg.profile.model,
      input_audio: {
        data: wavBase64,
        format: 'wav',
      },
    };
    if (cfg.sourceLang && cfg.sourceLang !== 'auto') body.language = cfg.sourceLang;
    if (promptHint?.trim()) body.prompt = promptHint.trim().slice(-180);

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${detail.slice(0, 220)}`);
    }
    const data = (await res.json()) as { text?: string };
    return cleanAsrTranscript(typeof data?.text === 'string' ? data.text : '');
  }

  // Standard OpenAI / SiliconFlow / Groq / whisper.cpp multipart upload
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === 'content-type') delete headers[k];
  }
  const wavBytes = base64ToUint8(wavBase64);
  const form = new FormData();
  form.append('file', new Blob([wavBytes], { type: 'audio/wav' }), 'speech.wav');
  form.append('model', cfg.profile.model);
  form.append('response_format', 'json');
  if (cfg.sourceLang && cfg.sourceLang !== 'auto') {
    form.append('language', cfg.sourceLang);
  }
  if (promptHint?.trim()) {
    form.append('prompt', promptHint.trim().slice(-180));
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: form,
    signal,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new SafeUserError(
      `ASR HTTP ${res.status}${detail ? `: ${detail.slice(0, 160)}` : ''}`,
    );
  }
  const textBody = await res.text();
  try {
    const parsed = JSON.parse(textBody) as { text?: string };
    return cleanAsrTranscript(typeof parsed?.text === 'string' ? parsed.text : '');
  } catch {
    return cleanAsrTranscript(textBody);
  }
}

async function callChatAudioEndpoint(
  cfg: ResolvedAsrConfig,
  wavBase64: string,
  promptHint: string | undefined,
  signal: AbortSignal,
): Promise<string> {
  const url = buildChatCompletionsUrl(cfg.profile.baseUrl, cfg.profile.exactEndpoint);
  assertSafeKeyTransport(url, Boolean(cfg.profile.apiKey.trim()));
  const headers = buildProviderHeaders(cfg.profile, url);

  const body = {
    model: cfg.profile.model,
    temperature: 0,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: buildTranscriptionInstruction(cfg.sourceLang, promptHint),
          },
          {
            type: 'input_audio',
            input_audio: {
              data: wavBase64,
              format: 'wav',
            },
          },
        ],
      },
    ],
  };

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new SafeUserError(
      `ASR HTTP ${res.status}${detail ? `: ${detail.slice(0, 160)}` : ''}`,
    );
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
  };
  const content = data?.choices?.[0]?.message?.content;
  const raw =
    typeof content === 'string'
      ? content
      : Array.isArray(content)
        ? content.map((c) => c?.text ?? '').join('')
        : '';
  return cleanAsrTranscript(raw);
}

async function callGeminiAudioEndpoint(
  cfg: ResolvedAsrConfig,
  wavBase64: string,
  promptHint: string | undefined,
  signal: AbortSignal,
): Promise<string> {
  const url = buildGeminiGenerateUrl(cfg.profile.baseUrl, cfg.profile.model, false);
  assertSafeKeyTransport(url, Boolean(cfg.profile.apiKey.trim()));
  const headers = buildProviderHeaders({ ...cfg.profile, apiFormat: 'gemini' }, url);

  const body = {
    contents: [
      {
        role: 'user',
        parts: [
          { text: buildTranscriptionInstruction(cfg.sourceLang, promptHint) },
          {
            inlineData: {
              mimeType: 'audio/wav',
              data: wavBase64,
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0,
    },
  };

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new SafeUserError(
      `ASR HTTP ${res.status}${detail ? `: ${detail.slice(0, 160)}` : ''}`,
    );
  }
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const raw =
    data?.candidates?.[0]?.content?.parts?.map((p) => p?.text ?? '').join('') ?? '';
  return cleanAsrTranscript(raw);
}

export async function transcribeAudioWav(params: {
  wavBase64: string;
  settings: UserSettings;
  promptHint?: string;
  signal: AbortSignal;
}): Promise<{ text: string; label: string }> {
  throwIfAborted(params.signal);
  const cfg = resolveAsrConfig(params.settings);
  if (!cfg) {
    throw new SafeUserError(t('error.noAsrProvider'));
  }

  const cleanB64 = params.wavBase64.replace(/^data:audio\/[^;]+;base64,/i, '').trim();
  if (!cleanB64) return { text: '', label: cfg.label };

  const linked = createLinkedSignal(params.signal);
  try {
    if (cfg.protocol === 'gemini') {
      const text = await callGeminiAudioEndpoint(cfg, cleanB64, params.promptHint, linked.signal);
      return { text, label: cfg.label };
    }

    if (cfg.protocol === 'chat-audio') {
      const text = await callChatAudioEndpoint(cfg, cleanB64, params.promptHint, linked.signal);
      return { text, label: cfg.label };
    }

    try {
      const text = await callTranscriptionsEndpoint(
        cfg,
        cleanB64,
        params.promptHint,
        linked.signal,
      );
      return { text, label: cfg.label };
    } catch (err) {
      // Automatic OpenRouter resilience: if `/audio/transcriptions` fails (e.g. model route unavailable),
      // seamlessly fall back to multimodal `google/gemini-2.5-flash` via `/chat/completions`!
      if (cfg.isOpenRouter && !linked.signal.aborted) {
        const fallbackCfg: ResolvedAsrConfig = {
          ...cfg,
          label: 'OpenRouter · google/gemini-2.5-flash',
          profile: { ...cfg.profile, model: 'google/gemini-2.5-flash' },
          protocol: 'chat-audio',
        };
        const text = await callChatAudioEndpoint(
          fallbackCfg,
          cleanB64,
          params.promptHint,
          linked.signal,
        );
        return { text, label: fallbackCfg.label };
      }
      if (err instanceof SafeUserError) throw err;
      throw new SafeUserError(err instanceof Error ? err.message : String(err));
    }
  } finally {
    linked.cleanup();
  }
}
