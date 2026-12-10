import { useState } from 'react';
import { SectionCard, ToggleCard } from '@/entrypoints/options/OptionPrimitives';
import {
  USERSCRIPT_BRIDGE_SNIPPET,
  createDefaultHookRules,
  exportHookRulesJson,
  parseHookRulesJson,
} from '@/lib/hooks/presets';
import { getUiLocale, t } from '@/lib/i18n';
import { normalizeHostname } from '@/lib/settings/storage';
import type { HookExtractorMode, ReadingHookRule, UserSettings } from '@/types';

interface Props {
  settings: UserSettings;
  persist: (next: UserSettings) => Promise<void>;
}

const EXTRACTOR_OPTIONS: ReadonlyArray<{
  value: HookExtractorMode;
  zh: string;
  en: string;
}> = [
  { value: 'section', zh: '章节正文 + LaTeX 公式', en: 'Section text + LaTeX' },
  { value: 'table', zh: '表格转 Markdown + 表注', en: 'Table → Markdown + caption' },
  { value: 'outline', zh: '摘要 + 全文章节目录', en: 'Abstract + paper outline' },
  { value: 'text', zh: '元素纯文本 + LaTeX 公式', en: 'Element text + LaTeX' },
];

function createBlankRule(isZh: boolean): ReadingHookRule {
  return {
    id: `custom-hook-${Date.now()}`,
    name: isZh ? '自定义论文动作' : 'Custom Paper Action',
    enabled: true,
    urlPattern: 'arxiv.org/html/*',
    selector: 'section.ltx_section',
    anchorSelector: ':scope > .ltx_title',
    extractor: 'section',
    buttonLabel: isZh ? '审稿视角' : 'Critique',
    promptTemplate: isZh
      ? '请以顶会审稿人视角，用 {{targetLang}} 指出本节最关键的 3 个潜在局限、隐含假设或值得追问的实验问题：'
      : 'Review this section like a top-tier conference reviewer in {{targetLang}}, listing the 3 most important limitations, hidden assumptions, or follow-up experiment questions:',
  };
}

export default function ReadingHooksPanel({ settings, persist }: Props) {
  const isZh = getUiLocale() === 'zh-CN';
  const hooks = settings.readingHooks;

  const [editingRule, setEditingRule] = useState<ReadingHookRule | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');
  const [exportCopied, setExportCopied] = useState(false);
  const [snippetCopied, setSnippetCopied] = useState(false);
  const [domainsDraft, setDomainsDraft] = useState(() =>
    hooks.userscriptBridgeDomains.join(', '),
  );

  const updateHooks = (patch: Partial<UserSettings['readingHooks']>) =>
    void persist({
      ...settings,
      readingHooks: { ...hooks, ...patch },
    });

  const handleToggleRule = (id: string, enabled: boolean) => {
    updateHooks({
      rules: hooks.rules.map((r) => (r.id === id ? { ...r, enabled } : r)),
    });
  };

  const handleDeleteRule = (id: string) => {
    if (editingRule?.id === id) {
      setEditingRule(null);
      setIsCreatingNew(false);
    }
    updateHooks({
      rules: hooks.rules.filter((r) => r.id !== id),
    });
  };

  const handleSaveEditor = () => {
    if (!editingRule) return;
    const cleaned: ReadingHookRule = {
      ...editingRule,
      name: editingRule.name.trim() || (isZh ? '未命名 Hook' : 'Untitled Hook'),
      buttonLabel: editingRule.buttonLabel.trim() || editingRule.name.trim() || 'AI',
      urlPattern: editingRule.urlPattern.trim() || '*',
      selector: editingRule.selector.trim(),
      anchorSelector: editingRule.anchorSelector?.trim() || undefined,
      promptTemplate: editingRule.promptTemplate.trim(),
    };
    if (!cleaned.selector || !cleaned.promptTemplate) return;

    const exists = hooks.rules.some((r) => r.id === cleaned.id);
    const nextRules = exists
      ? hooks.rules.map((r) => (r.id === cleaned.id ? cleaned : r))
      : [...hooks.rules, cleaned];

    setEditingRule(null);
    setIsCreatingNew(false);
    updateHooks({ rules: nextRules });
  };

  const handleResetPresets = () => {
    const defaults = createDefaultHookRules(isZh ? 'zh-CN' : 'en');
    const customRules = hooks.rules.filter((r) => !r.builtIn);
    setEditingRule(null);
    setIsCreatingNew(false);
    updateHooks({ rules: [...defaults, ...customRules] });
  };

  const handleExportJson = async () => {
    try {
      await navigator.clipboard.writeText(exportHookRulesJson(hooks.rules));
      setExportCopied(true);
      window.setTimeout(() => setExportCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleImportSubmit = () => {
    try {
      const imported = parseHookRulesJson(importText);
      setImportError('');
      setImportText('');
      setImportOpen(false);
      updateHooks({ rules: [...hooks.rules, ...imported] });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : t('error.template.invalidJson'));
    }
  };

  const commitBridgeDomains = (raw: string) => {
    const parsed = Array.from(
      new Set(
        raw
          .split(/[\n,\s]+/)
          .map((d) => normalizeHostname(d.replace(/^https?:\/\//i, '').split('/')[0]))
          .filter(Boolean),
      ),
    );
    updateHooks({ userscriptBridgeDomains: parsed });
  };

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(USERSCRIPT_BRIDGE_SNIPPET);
      setSnippetCopied(true);
      window.setTimeout(() => setSnippetCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <SectionCard
      title={
        isZh
          ? '4. 论文阅读 Hook & 油猴脚本桥接'
          : '4. Reading Hooks & Userscript Bridge'
      }
      description={
        isZh
          ? '开箱支持 arXiv HTML（arxiv.org/html/*）章节总结、表格解读、论文速览与定理拆解；支持像油猴一样自定义任意站点 CSS 规则与 Prompt，也可安全桥接 Tampermonkey 脚本。'
          : 'Built-in arXiv HTML section summaries, table insights, paper briefs, and theorem explanations—plus customizable CSS+Prompt hooks and an opt-in Tampermonkey bridge.'
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-60 flex-1">
            <ToggleCard
              label={isZh ? '启用页面阅读 Hook 按钮' : 'Enable on-page reading hooks'}
              hint={
                isZh
                  ? '在命中的论文标题、表格或自定义元素旁显示清淡的「✦」快捷入口'
                  : 'Shows subtle inline "✦" pills on matched paper sections, tables, or custom elements'
              }
              checked={hooks.enabled}
              onChange={(enabled) => updateHooks({ enabled })}
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setImportOpen(false);
                setIsCreatingNew(true);
                setEditingRule(createBlankRule(isZh));
              }}
              className="cursor-pointer rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              {isZh ? '+ 新建规则' : '+ New Hook'}
            </button>
            <button
              type="button"
              onClick={() => {
                setImportOpen((v) => !v);
                setImportError('');
              }}
              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {isZh ? '导入 JSON' : 'Import'}
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {exportCopied ? t('common.copied') : isZh ? '导出 JSON' : 'Export'}
            </button>
            <button
              type="button"
              onClick={handleResetPresets}
              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-800"
            >
              {isZh ? '恢复 arXiv 默认' : 'Reset Presets'}
            </button>
          </div>
        </div>

        {importOpen && (
          <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3">
            <textarea
              rows={3}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={
                isZh
                  ? '粘贴 juxta-hooks-v1 JSON 规则数组或单条规则对象…'
                  : 'Paste a juxta-hooks-v1 JSON rule bundle…'
              }
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs outline-none focus:border-blue-500"
            />
            {importError && <p className="mt-1 text-[11px] text-red-600">{importError}</p>}
            <div className="mt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setImportOpen(false);
                  setImportError('');
                }}
                className="cursor-pointer rounded-lg px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-100"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={!importText.trim()}
                onClick={handleImportSubmit}
                className="cursor-pointer rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {isZh ? '确认导入' : 'Import'}
              </button>
            </div>
          </div>
        )}

        {editingRule && (
          <div className="rounded-xl border border-blue-200 bg-blue-50/30 p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold text-blue-900">
                {isCreatingNew
                  ? isZh
                    ? '新建阅读 Hook 规则'
                    : 'New Reading Hook Rule'
                  : isZh
                    ? `编辑规则：${editingRule.name}`
                    : `Edit Rule: ${editingRule.name}`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setEditingRule(null);
                  setIsCreatingNew(false);
                }}
                className="cursor-pointer text-xs text-slate-500 hover:text-slate-800"
              >
                {t('common.cancel')}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  {isZh ? '规则名称' : 'Rule Name'}
                </label>
                <input
                  type="text"
                  value={editingRule.name}
                  onChange={(e) => setEditingRule({ ...editingRule, name: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  {isZh ? '按钮短文案' : 'Button Label'}
                </label>
                <input
                  type="text"
                  value={editingRule.buttonLabel}
                  onChange={(e) => setEditingRule({ ...editingRule, buttonLabel: e.target.value })}
                  placeholder={isZh ? '例如：总结本节 / 审稿挑刺' : 'e.g. Summarize / Critique'}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  {isZh ? 'URL 匹配（通配符，逗号分隔）' : 'URL Pattern (wildcards, comma-separated)'}
                </label>
                <input
                  type="text"
                  value={editingRule.urlPattern}
                  onChange={(e) => setEditingRule({ ...editingRule, urlPattern: e.target.value })}
                  placeholder="arxiv.org/html/*, openreview.net/*"
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  {isZh ? '内容提取方式' : 'Content Extractor'}
                </label>
                <select
                  value={editingRule.extractor}
                  onChange={(e) =>
                    setEditingRule({
                      ...editingRule,
                      extractor: e.target.value as HookExtractorMode,
                    })
                  }
                  className="w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-500"
                >
                  {EXTRACTOR_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {isZh ? opt.zh : opt.en}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  {isZh ? '目标容器 CSS 选择器' : 'Target Container CSS Selector'}
                </label>
                <input
                  type="text"
                  value={editingRule.selector}
                  onChange={(e) => setEditingRule({ ...editingRule, selector: e.target.value })}
                  placeholder="section.ltx_section, figure.ltx_table"
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  {isZh ? '按钮锚点选择器（可选）' : 'Button Anchor Selector (Optional)'}
                </label>
                <input
                  type="text"
                  value={editingRule.anchorSelector ?? ''}
                  onChange={(e) =>
                    setEditingRule({ ...editingRule, anchorSelector: e.target.value })
                  }
                  placeholder=":scope > .ltx_title"
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs outline-none focus:border-blue-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-700">
                  <span>{isZh ? 'Prompt 模板' : 'Prompt Template'}</span>
                  <span className="font-mono text-[10px] font-normal text-slate-500">
                    {'{{targetLang}} {{title}} {{heading}} {{caption}} {{text}}'}
                  </span>
                </label>
                <textarea
                  rows={4}
                  value={editingRule.promptTemplate}
                  onChange={(e) =>
                    setEditingRule({ ...editingRule, promptTemplate: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingRule(null);
                  setIsCreatingNew(false);
                }}
                className="cursor-pointer rounded-lg px-3 py-1.5 text-xs text-slate-500 hover:bg-slate-100"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={!editingRule.selector.trim() || !editingRule.promptTemplate.trim()}
                onClick={handleSaveEditor}
                className="cursor-pointer rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {t('common.save')}
              </button>
            </div>
          </div>
        )}

        {/* Rule list */}
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {hooks.rules.length === 0 ? (
            <li className="px-4 py-4 text-center text-xs text-slate-400">
              {isZh
                ? '暂无规则，点击上方「+ 新建规则」或「恢复 arXiv 默认」添加'
                : 'No hook rules yet — click "+ New Hook" or "Reset Presets" above'}
            </li>
          ) : (
            hooks.rules.map((rule) => {
              const extractorMeta = EXTRACTOR_OPTIONS.find((e) => e.value === rule.extractor);
              return (
                <li
                  key={rule.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={(e) => handleToggleRule(rule.id, e.target.checked)}
                      className="h-3.5 w-3.5 shrink-0 accent-blue-600"
                    />
                    <span className="shrink-0 rounded-full border border-blue-200 bg-blue-50/70 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                      ✦ {rule.buttonLabel}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                        <span className="truncate">{rule.name}</span>
                        {rule.builtIn && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.2 text-[10px] font-normal text-slate-500">
                            {isZh ? '内置' : 'Built-in'}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                        <span className="font-mono text-slate-500">{rule.urlPattern}</span>
                        <span>·</span>
                        <span>{isZh ? extractorMeta?.zh : extractorMeta?.en}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsCreatingNew(false);
                        setEditingRule({ ...rule });
                      }}
                      className="cursor-pointer rounded px-2 py-1 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                    >
                      {isZh ? '编辑' : 'Edit'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteRule(rule.id)}
                      className="cursor-pointer rounded px-2 py-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      {t('common.delete')}
                    </button>
                  </div>
                </li>
              );
            })
          )}
        </ul>

        {/* Layer 2: Opt-in Tampermonkey / Userscript Bridge */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <label className="flex flex-1 cursor-pointer items-start justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  {isZh
                    ? '油猴脚本（Tampermonkey / Violentmonkey）安全桥接（高级）'
                    : 'Tampermonkey / Userscript Safe Bridge (Advanced)'}
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                  {isZh
                    ? '允许白名单域名上的油猴脚本通过 window.dispatchEvent(new CustomEvent("juxta:run" / "juxta:register-hooks")) 复用 Juxta 的大模型与流式浮窗。强制要求真实用户点击触发，API Key 永不暴露给网页或脚本。'
                    : 'Allow userscripts on allowlisted domains to trigger Juxta via CustomEvent("juxta:run" / "juxta:register-hooks"). Requires an active user gesture; API keys never leave the extension background.'}
                </p>
              </div>
              <input
                type="checkbox"
                data-testid="toggle-userscript-bridge"
                checked={hooks.enableUserscriptBridge}
                onChange={(e) =>
                  updateHooks({ enableUserscriptBridge: e.target.checked })
                }
                className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600"
              />
            </label>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3">
            <label
              htmlFor="jx-bridge-domains"
              className="text-[11px] font-semibold text-slate-700"
            >
              {isZh ? '允许域名白名单：' : 'Allowlisted domains:'}
            </label>
            <input
              id="jx-bridge-domains"
              type="text"
              value={domainsDraft}
              onChange={(e) => setDomainsDraft(e.target.value)}
              onBlur={() => commitBridgeDomains(domainsDraft)}
              placeholder="arxiv.org, openreview.net"
              className="min-w-48 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-800 outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={handleCopySnippet}
              className="cursor-pointer rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
            >
              {snippetCopied
                ? t('common.copied')
                : isZh
                  ? '复制油猴示例模板'
                  : 'Copy Userscript Example'}
            </button>
          </div>
        </div>
      </div>
    </SectionCard>
  );
}
