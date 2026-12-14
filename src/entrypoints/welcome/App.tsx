import { useEffect, useMemo, useRef, useState } from 'react';
import { getUiLocale } from '@/lib/i18n';
import {
  TARGET_LANGUAGES,
  getHoverTriggerKeyLabel,
  getToggleShortcutLabel,
  readBoundToggleShortcut,
} from '@/lib/settings/defaults';
import { getSettings, saveSettings } from '@/lib/settings/storage';
import { createStreamClient } from '@/lib/stream-client';
import type { TargetLanguage, UserSettings } from '@/types';

const DEMO_EN =
  'Juxta translates webpages, YouTube & Netflix subtitles, and PDFs side by side while preserving inline code, links, and math formulas.';
const DEMO_ZH =
  'Juxta 支持网页、YouTube / Netflix 字幕与原位 PDF 双语对照阅读，自动保留代码块、数学公式与可点击链接。';

export default function App() {
  const isZh = getUiLocale() === 'zh-CN';
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [shortcut, setShortcut] = useState<string>(getToggleShortcutLabel());
  const [savedToast, setSavedToast] = useState(false);

  const [demoState, setDemoState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [demoTranslated, setDemoTranslated] = useState('');
  const [demoError, setDemoError] = useState('');
  const [demoEngine, setDemoEngine] = useState('');

  const streamClientRef = useRef(createStreamClient());
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    document.title = isZh ? '欢迎使用 Juxta · 随心译' : 'Welcome to Juxta';
    getSettings().then(setSettings);
    readBoundToggleShortcut().then(setShortcut);
    const client = streamClientRef.current;
    return () => {
      abortRef.current?.abort();
      client.dispose();
    };
  }, [isZh]);

  const sampleText = useMemo(() => {
    if (settings?.targetLang === 'en') return DEMO_ZH;
    return DEMO_EN;
  }, [settings?.targetLang]);

  const handleTargetLangChange = async (nextLang: TargetLanguage) => {
    if (!settings) return;
    const next: UserSettings = {
      ...settings,
      targetLang: nextLang,
      inputTranslate: {
        ...settings.inputTranslate,
        targetLang: nextLang === 'en' ? 'zh-CN' : 'en',
      },
    };
    setSettings(next);
    await saveSettings(next);
    setDemoState('idle');
    setDemoTranslated('');
    setDemoError('');
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 1600);
  };

  const handleTryDemo = async () => {
    if (!settings) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setDemoState('loading');
    setDemoTranslated('');
    setDemoError('');

    try {
      const res = await streamClientRef.current.translateBatch({
        items: [{ id: 1, text: sampleText }],
        targetLang: settings.targetLang,
        scene: 'webpage',
        context: { pageTitle: 'Juxta Quick Start' },
        signal: controller.signal,
        onItemUpdate(update) {
          setDemoTranslated(update.text);
        },
      });
      if (controller.signal.aborted) return;
      if (res.engineLabel) setDemoEngine(res.engineLabel);
      setDemoState('done');
    } catch (err) {
      if (controller.signal.aborted) return;
      setDemoError(err instanceof Error ? err.message : String(err));
      setDemoState('error');
    }
  };

  const hoverKey = getHoverTriggerKeyLabel(settings?.hoverTriggerKey ?? 'Alt');

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-50 px-5 py-10">
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Hero */}
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-4">
            <img
              src="/icon/128.png"
              alt="Juxta"
              className="h-14 w-14 rounded-2xl shadow-sm ring-1 ring-slate-200/70"
            />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-slate-900">
                  {isZh ? '欢迎使用 Juxta · 随心译' : 'Welcome to Juxta'}
                </h1>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200/80">
                  {isZh ? '免费机翻开箱即用' : 'Free Built-in Ready'}
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-600">
                {isZh
                  ? '无需注册登录，网页、YouTube / Netflix 双语字幕、原位 PDF 与论文图表解读即刻开启。'
                  : 'No account or subscription required. Bilingual web pages, YouTube & Netflix subtitles, PDFs, and AI paper figure reading.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => chrome.runtime.openOptionsPage()}
            className="cursor-pointer rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-blue-700"
          >
            {isZh ? '配置大模型 / 打开设置' : 'Configure AI / Settings'}
          </button>
        </header>

        {/* Step 1: Target Language + Interactive Sandbox */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {isZh ? '1. 确认目标语言，马上试译一段' : '1. Confirm Your Target Language & Try It Now'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '已按你的浏览器语言自动预设，随时可在右上角弹窗或设置中切换。'
                  : 'Pre-selected from your browser language. Change anytime from the popup or settings.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label={isZh ? '目标语言' : 'Target language'}
                value={settings?.targetLang ?? 'zh-CN'}
                onChange={(e) => handleTargetLangChange(e.target.value as TargetLanguage)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 shadow-xs focus:border-blue-500 focus:outline-none"
              >
                {TARGET_LANGUAGES.map((lang) => (
                  <option key={lang.value} value={lang.value}>
                    {lang.label}
                  </option>
                ))}
              </select>
              {savedToast && (
                <span className="text-xs font-medium text-emerald-600">
                  {isZh ? '已保存' : 'Saved'}
                </span>
              )}
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <p className="text-sm leading-relaxed text-slate-800">{sampleText}</p>
            {demoTranslated && (
              <p className="mt-2.5 border-l-2 border-blue-500 pl-3 text-sm leading-relaxed text-blue-900/90">
                {demoTranslated}
              </p>
            )}
            {demoState === 'error' && (
              <p className="mt-2 text-xs text-red-600">
                {isZh ? `试译失败：${demoError}` : `Translation failed: ${demoError}`}
              </p>
            )}
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                disabled={demoState === 'loading' || !settings}
                onClick={handleTryDemo}
                className="cursor-pointer rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {demoState === 'loading'
                  ? isZh
                    ? '正在流式翻译…'
                    : 'Translating…'
                  : demoState === 'done'
                    ? isZh
                      ? '重新试译'
                      : 'Translate Again'
                    : isZh
                      ? '✦ 一键试译示例段落（免 Key）'
                      : '✦ Try Instant Bilingual Translation (No Key Needed)'}
              </button>
              {demoEngine && demoState === 'done' && (
                <span className="text-xs text-slate-500">
                  {isZh ? `当前引擎：${demoEngine}` : `Engine: ${demoEngine}`}
                </span>
              )}
            </div>
          </div>
        </section>

        {/* Step 2: Pin + Shortcuts */}
        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <h2 className="text-sm font-semibold text-slate-900">
              {isZh ? '2. 把 Juxta 固定到工具栏' : '2. Pin Juxta to Your Toolbar'}
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              {isZh
                ? '点击浏览器右上角拼图图标 🧩，点亮 Juxta 右侧的图钉 📌。之后点击图标即可一键切换双语对照、纯译文、单站点自动翻译，或直接把当前 PDF 切入双语阅读器。'
                : 'Click the puzzle icon 🧩 in the top-right corner of Chrome and pin Juxta 📌 for one-click bilingual toggle, per-site rules, and instant PDF reader launch.'}
            </p>
            <div className="mt-3 inline-flex items-center gap-2 rounded-lg bg-blue-50/70 px-3 py-1.5 text-xs font-medium text-blue-700">
              <span>🧩</span>
              <span>→</span>
              <span>📌 Juxta</span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <h2 className="text-sm font-semibold text-slate-900">
              {isZh ? '3. 记住 3 个高频顺手动作' : '3. Three Everyday Shortcuts'}
            </h2>
            <ul className="mt-2 space-y-1.5 text-xs text-slate-600">
              <li className="flex items-center justify-between gap-2">
                <span>{isZh ? '整页双语 / 还原原文' : 'Toggle full-page bilingual'}</span>
                <kbd className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200">
                  {shortcut}
                </kbd>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>{isZh ? '按住悬停单段速译' : 'Hover-translate one paragraph'}</span>
                <kbd className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200">
                  {hoverKey}
                </kbd>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>{isZh ? '划词弹窗 / 输入框直译' : 'Select text or translate input'}</span>
                <kbd className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200">
                  {isZh ? '划词 · Alt/⌥ + T' : 'Highlight · Alt/⌥ + T'}
                </kbd>
              </li>
            </ul>
          </div>
        </section>

        {/* Step 3: Highlights */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-semibold text-slate-900">
            {isZh ? '更多特色场景（全功能开放，零会员墙）' : 'Built for Deep Reading (100% Free & Open Source)'}
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-3.5">
              <div className="text-xs font-semibold text-slate-900">
                {isZh ? '论文 & 图表 AI 读图' : 'Paper & Figure AI Reading'}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {isZh
                  ? '打开 arXiv HTML 自动出现「总结本节 / 解读表格」清淡按钮；悬停大图或 PDF 内一键「读图」解释架构图。'
                  : 'Subtle section summary & table explain hooks on arXiv HTML, plus hover or PDF figure AI summaries.'}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3.5">
              <div className="text-xs font-semibold text-slate-900">
                {isZh ? 'YouTube & Netflix 字幕' : 'YouTube & Netflix Subtitles'}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {isZh
                  ? '自动呈现双语字幕、可搜索跳转的字幕侧栏，并支持一键导出 SRT。'
                  : 'Automatic dual subtitles with a searchable jump-to-cue transcript sidebar and SRT export.'}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3.5">
              <div className="text-xs font-semibold text-slate-900">
                {isZh ? '自带大模型（BYOK）' : 'Bring Your Own LLM (BYOK)'}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {isZh
                  ? '内置微软/谷歌/Chrome 离线引擎免费即用，也可在设置里填入自己的 API Key 或本地模型，密钥仅存本机。'
                  : 'Start with free built-in engines, or plug in your own API key or local model anytime. Keys stay local.'}
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs text-slate-500">
            <span>
              {isZh
                ? '开源地址：github.com/duanqy1995/juxta · 零账号、零遥测'
                : 'Open source at github.com/duanqy1995/juxta · Zero account, zero telemetry'}
            </span>
            <div className="flex items-center gap-3">
              <a
                href="https://github.com/duanqy1995/juxta"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-slate-600 hover:text-blue-600"
              >
                GitHub
              </a>
              <button
                type="button"
                onClick={() => chrome.runtime.openOptionsPage()}
                className="cursor-pointer font-medium text-blue-600 hover:text-blue-700"
              >
                {isZh ? '前往完整设置 →' : 'Open Full Settings →'}
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
