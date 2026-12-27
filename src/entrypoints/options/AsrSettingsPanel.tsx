import { useState } from 'react';
import { resolveAsrConfig } from '@/lib/asr/client';
import { ASR_PRESETS, getAsrPreset } from '@/lib/asr/presets';
import { getUiLocale } from '@/lib/i18n';
import { endpointOrigin, isLoopbackUrl } from '@/lib/llm/transport';
import { sendToBackground } from '@/lib/messaging';
import { hasApiKey } from '@/lib/translation/engine';
import type {
  AsrProtocol,
  AsrProvider,
  AsrSettings,
  AsrSourceLang,
  TestConnectionResult,
  UserSettings,
} from '@/types';

interface Props {
  settings: UserSettings;
  persist: (next: UserSettings) => Promise<void>;
  persistDebounced: (next: UserSettings) => void;
}

const SOURCE_LANG_OPTIONS: ReadonlyArray<{ value: AsrSourceLang; labelZh: string; labelEn: string }> = [
  { value: 'auto', labelZh: '自动识别语言（推荐）', labelEn: 'Auto-detect language (recommended)' },
  { value: 'en', labelZh: 'English（英语讲座/播客）', labelEn: 'English' },
  { value: 'zh', labelZh: '中文', labelEn: 'Chinese' },
  { value: 'ja', labelZh: '日本語', labelEn: 'Japanese' },
  { value: 'ko', labelZh: '한국어', labelEn: 'Korean' },
  { value: 'es', labelZh: 'Español', labelEn: 'Spanish' },
  { value: 'fr', labelZh: 'Français', labelEn: 'French' },
  { value: 'de', labelZh: 'Deutsch', labelEn: 'German' },
  { value: 'ru', labelZh: 'Русский', labelEn: 'Russian' },
];

export default function AsrSettingsPanel({ settings, persist, persistDebounced }: Props) {
  const isZh = getUiLocale() === 'zh-CN';
  const { asr } = settings;
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestConnectionResult | null>(null);

  const resolved = resolveAsrConfig(settings);
  const targetOrigin = endpointOrigin(asr.baseUrl);
  const reusedProfile =
    asr.provider !== 'follow' &&
    !asr.apiKey.trim() &&
    !asr.hasApiKey &&
    targetOrigin
      ? settings.profiles.find(
          (p) => endpointOrigin(p.baseUrl) === targetOrigin && hasApiKey(p),
        )
      : undefined;

  const patchAsr = (patch: Partial<AsrSettings>, immediate = true) => {
    setTestResult(null);
    const nextAsr: AsrSettings = { ...asr, ...patch };
    if (patch.baseUrl !== undefined && endpointOrigin(patch.baseUrl) !== targetOrigin) {
      nextAsr.apiKey = '';
      nextAsr.hasApiKey = undefined;
    }
    const next = { ...settings, asr: nextAsr };
    if (immediate) void persist(next);
    else persistDebounced(next);
  };

  const handleSelectProvider = (provider: AsrProvider) => {
    setTestResult(null);
    if (provider === 'follow' || provider === 'custom') {
      patchAsr({ provider }, true);
      return;
    }
    const preset = getAsrPreset(provider);
    if (!preset) return;
    const sameOrigin = endpointOrigin(preset.baseUrl) === targetOrigin;
    void persist({
      ...settings,
      asr: {
        ...asr,
        provider,
        baseUrl: preset.baseUrl,
        model: preset.model,
        protocol: preset.protocol,
        authMode: preset.authMode,
        apiKey: sameOrigin ? asr.apiKey : '',
        hasApiKey: sameOrigin ? asr.hasApiKey : undefined,
      },
    });
  };

  const handleTestAsr = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await sendToBackground({ type: 'TEST_ASR_CONNECTION', settings });
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        latencyMs: 0,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTesting(false);
    }
  };

  const needsManualConfig = asr.provider !== 'follow';
  const requiresKey = asr.authMode !== 'none' && !isLoopbackUrl(asr.baseUrl);

  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-slate-900">
            {isZh
              ? '🎙 无字幕视频实时语音转录（AI 生成双语字幕）'
              : '🎙 Live Speech-to-Text for Videos Without Captions'}
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {isZh
              ? '遇到没有字幕轨的 YouTube / Google 搜索浮层 / 网页视频时，点击播放器右上角「🎙 AI 字幕」即可按需实时识别语音并翻译（仅在手动开启时采集音频，暂停/静音自动跳过零消耗）。'
              : 'Click "🎙 AI CC" on any YouTube, embedded, or HTML5 video without captions to transcribe speech into live bilingual subtitles on demand (skips silence automatically).'}
          </p>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="jx-asr-provider">
            {isZh ? '语音识别渠道' : 'ASR Provider'}
          </label>
          <select
            id="jx-asr-provider"
            value={asr.provider}
            onChange={(e) => handleSelectProvider(e.target.value as AsrProvider)}
            className="w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-500"
          >
            <option value="follow">
              {isZh
                ? '自动跟随上方已配置模型（OpenRouter / Gemini / OpenAI / 硅基流动 / Groq）'
                : 'Auto-follow configured LLM above (OpenRouter / Gemini / OpenAI / Groq)'}
            </option>
            {ASR_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {isZh ? `${p.labelZh} — ${p.badgeZh}` : `${p.labelEn} — ${p.badgeEn}`}
              </option>
            ))}
            <option value="custom">
              {isZh ? '自定义 OpenAI 兼容语音网关' : 'Custom OpenAI-compatible ASR gateway'}
            </option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="jx-asr-lang">
            {isZh ? '视频原音语言' : 'Spoken Audio Language'}
          </label>
          <select
            id="jx-asr-lang"
            value={asr.sourceLang}
            onChange={(e) => patchAsr({ sourceLang: e.target.value as AsrSourceLang }, true)}
            className="w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-500"
          >
            {SOURCE_LANG_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {isZh ? opt.labelZh : opt.labelEn}
              </option>
            ))}
          </select>
        </div>
      </div>

      {needsManualConfig && (
        <div className="mt-3 grid grid-cols-1 gap-3 border-t border-slate-200/80 pt-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-600">Base URL</label>
            <input
              type="text"
              value={asr.baseUrl}
              onChange={(e) => patchAsr({ baseUrl: e.target.value }, false)}
              placeholder="https://api.siliconflow.cn/v1"
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-600">
              {isZh ? '语音模型名称' : 'ASR Model'}
            </label>
            <input
              type="text"
              value={asr.model}
              onChange={(e) => patchAsr({ model: e.target.value }, false)}
              placeholder={
                asr.provider === 'openrouter'
                  ? 'openai/whisper-large-v3-turbo 或 google/gemini-2.5-flash'
                  : 'FunAudioLLM/SenseVoiceSmall'
              }
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-blue-500"
            />
          </div>

          {requiresKey && (
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                API Key
                {reusedProfile && (
                  <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                    {isZh
                      ? `✓ 已自动复用上方「${reusedProfile.name}」密钥（留空即可）`
                      : `✓ Reusing key from "${reusedProfile.name}" above`}
                  </span>
                )}
              </label>
              <input
                type="password"
                value={asr.apiKey}
                onChange={(e) =>
                  patchAsr(
                    {
                      apiKey: e.target.value,
                      hasApiKey: Boolean(e.target.value.trim()) || undefined,
                    },
                    false,
                  )
                }
                placeholder={
                  reusedProfile
                    ? isZh
                      ? `留空默认复用「${reusedProfile.name}」密钥，或填写独立 Key`
                      : `Leave blank to reuse "${reusedProfile.name}" key`
                    : asr.hasApiKey
                      ? '••••••••••••••••（已加密保存）'
                      : 'sk-...'
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-blue-500"
              />
            </div>
          )}

          {asr.provider === 'custom' && (
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                {isZh ? '请求协议' : 'Audio Protocol'}
              </label>
              <select
                value={asr.protocol}
                onChange={(e) => patchAsr({ protocol: e.target.value as AsrProtocol }, true)}
                className="w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-500"
              >
                <option value="auto">
                  {isZh ? '自动匹配（Whisper / SenseVoice 走 transcriptions，多模态走 chat）' : 'Auto'}
                </option>
                <option value="transcriptions">POST /v1/audio/transcriptions (Whisper / SenseVoice)</option>
                <option value="chat-audio">POST /v1/chat/completions (OpenRouter / GPT input_audio)</option>
                <option value="gemini">Google Gemini generateContent (inlineData audio/wav)</option>
              </select>
            </div>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className={resolved ? 'text-slate-600' : 'text-amber-700'}>
          {resolved
            ? isZh
              ? `当前生效语音渠道：${resolved.label}`
              : `Active ASR: ${resolved.label}`
            : isZh
              ? '当前未检测到支持语音的模型（例如仅配了纯文本 DeepSeek）：可在上方下拉选择免费的「硅基流动 SenseVoice」、「OpenRouter」或「Groq Whisper」。'
              : 'No audio-capable model configured yet. Pick free SiliconFlow SenseVoice, OpenRouter, Groq Whisper, or Local Whisper above.'}
        </span>
        {resolved && (
          <button
            type="button"
            disabled={testing}
            onClick={() => void handleTestAsr()}
            className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            {testing
              ? isZh
                ? '测试中…'
                : 'Testing…'
              : isZh
                ? '测试语音接口'
                : 'Test ASR'}
          </button>
        )}
      </div>

      {testResult && (
        <div
          className={`mt-2 rounded-lg px-2.5 py-1.5 text-[11px] ${
            testResult.ok
              ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
              : 'bg-red-50 text-red-700 ring-1 ring-red-200'
          }`}
        >
          {testResult.ok
            ? isZh
              ? `✓ 语音接口连通正常（${testResult.latencyMs} ms · ${testResult.reply ?? ''}）`
              : `✓ ASR connected (${testResult.latencyMs} ms · ${testResult.reply ?? ''})`
            : `✕ ${testResult.error ?? 'Failed'}`}
        </div>
      )}
    </div>
  );
}
