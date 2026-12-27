import type { AsrProtocol, AsrProvider, ProviderAuthMode } from '@/types';

export interface AsrPreset {
  id: Exclude<AsrProvider, 'follow' | 'custom'>;
  labelZh: string;
  labelEn: string;
  badgeZh: string;
  badgeEn: string;
  descZh: string;
  descEn: string;
  baseUrl: string;
  model: string;
  protocol: AsrProtocol;
  authMode: ProviderAuthMode;
}

export const ASR_PRESETS: ReadonlyArray<AsrPreset> = [
  {
    id: 'siliconflow',
    labelZh: '硅基流动 SenseVoice（免费轻量）',
    labelEn: 'SiliconFlow SenseVoice (Free)',
    badgeZh: '￥0 免费模型 · 中英日韩极快',
    badgeEn: 'Free model · Fast CJK & EN',
    descZh: '硅基流动 FunAudioLLM/SenseVoiceSmall 永久免费模型，识别快、中英混读准',
    descEn: 'Free FunAudioLLM/SenseVoiceSmall endpoint with fast multilingual recognition',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'FunAudioLLM/SenseVoiceSmall',
    protocol: 'transcriptions',
    authMode: 'bearer',
  },
  {
    id: 'openrouter',
    labelZh: 'OpenRouter（Whisper / Gemini 音频）',
    labelEn: 'OpenRouter (Whisper / Gemini Audio)',
    badgeZh: '自动复用上方 OpenRouter Key',
    badgeEn: 'Reuses your OpenRouter key',
    descZh: '兼容 OpenRouter /audio/transcriptions (Whisper) 与多模态音频模型（如 google/gemini-2.5-flash）',
    descEn: 'Supports OpenRouter /audio/transcriptions (Whisper) and multimodal audio chat models',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/whisper-large-v3-turbo',
    protocol: 'auto',
    authMode: 'bearer',
  },
  {
    id: 'groq',
    labelZh: 'Groq Whisper Turbo（免费高速额度）',
    labelEn: 'Groq Whisper Turbo (Free Tier)',
    badgeZh: '~0.2s 极低延迟',
    badgeEn: 'Ultra-low latency',
    descZh: 'Groq 托管的 whisper-large-v3-turbo，含免费额度，适合英文与技术讲座实时字幕',
    descEn: 'Groq-hosted whisper-large-v3-turbo with free tier and sub-second latency',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'whisper-large-v3-turbo',
    protocol: 'transcriptions',
    authMode: 'bearer',
  },
  {
    id: 'gemini',
    labelZh: 'Google Gemini 音频直识',
    labelEn: 'Google Gemini Audio',
    badgeZh: '含免费额度 · 自动复用 Key',
    badgeEn: 'Free tier · Reuses Gemini key',
    descZh: '直接使用 Gemini 2.5 Flash 原生多模态音频理解输出准确字幕',
    descEn: 'Uses Gemini 2.5 Flash native audio understanding for accurate transcription',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
    protocol: 'gemini',
    authMode: 'x-api-key',
  },
  {
    id: 'openai',
    labelZh: 'OpenAI 官方（gpt-4o-mini-transcribe）',
    labelEn: 'OpenAI Transcribe',
    badgeZh: '自动复用 OpenAI Key',
    badgeEn: 'Reuses OpenAI key',
    descZh: 'OpenAI /v1/audio/transcriptions 官方语音转写模型',
    descEn: 'Official OpenAI /v1/audio/transcriptions endpoint',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini-transcribe',
    protocol: 'transcriptions',
    authMode: 'bearer',
  },
  {
    id: 'local',
    labelZh: '本地离线 Whisper（免 Key 免费）',
    labelEn: 'Local Whisper Server (No Key)',
    badgeZh: '100% 本地隐私',
    badgeEn: '100% Local & Free',
    descZh: '兼容本地 whisper.cpp / faster-whisper-server / Speaches 的 /v1/audio/transcriptions',
    descEn: 'Works with local whisper.cpp, faster-whisper-server, or Speaches on localhost',
    baseUrl: 'http://127.0.0.1:8080/v1',
    model: 'whisper-1',
    protocol: 'transcriptions',
    authMode: 'none',
  },
];

export function getAsrPreset(provider: AsrProvider): AsrPreset | undefined {
  return ASR_PRESETS.find((p) => p.id === provider);
}
