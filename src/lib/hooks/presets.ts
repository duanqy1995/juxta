import { SafeUserError } from '@/lib/http';
import { getUiLocale, t } from '@/lib/i18n';
import {
  HOOK_EXTRACTOR_MODES,
  type HookExtractorMode,
  type ReadingHookRule,
  type ReadingHooksSettings,
} from '@/types';

const HOOK_TEMPLATE_SCHEMA = 'juxta-hooks-v1';
export const MAX_READING_HOOK_RULES = 50;

export function createDefaultHookRules(locale: 'zh-CN' | 'en' = getUiLocale()): ReadingHookRule[] {
  const isZh = locale === 'zh-CN';
  return [
    {
      id: 'builtin-arxiv-section-summary',
      name: isZh ? 'arXiv 章节总结' : 'arXiv Section Summary',
      enabled: true,
      urlPattern: 'arxiv.org/html/*',
      selector: 'section.ltx_section, section.ltx_subsection, section.ltx_appendix',
      anchorSelector: ':scope > .ltx_title',
      extractor: 'section',
      buttonLabel: isZh ? '总结本节' : 'Summarize',
      promptTemplate: isZh
        ? [
            '请结合论文标题与本节内容，用 {{targetLang}} 输出一份精炼、高信息密度的章节总结（纯文本分段，不要 Markdown 代码块）：',
            '【一句话核心】用 1–2 句话点明本节最核心的观点、方法或实验结论。',
            '【方法与论证要点】用 3–5 条要点（• 开头）拆解本节的关键设计、推理链或实验发现。',
            '【关键公式与术语】提炼本节核心数学符号、公式含义或关键术语（无则省略）。',
          ].join('\n')
        : [
            'Summarize this paper section concisely in {{targetLang}} (clean plain text, no code fences):',
            '[Core Takeaway] 1–2 crisp sentences capturing the main point, method, or finding.',
            '[Key Points] 3–5 concise bullets ("• ") breaking down the mechanism, argument, or results.',
            '[Key Math & Terms] Briefly clarify key notation, equations, or domain terms (omit if none).',
          ].join('\n'),
      builtIn: true,
    },
    {
      id: 'builtin-arxiv-table-explain',
      name: isZh ? 'arXiv 表格解读' : 'arXiv Table Insights',
      enabled: true,
      urlPattern: 'arxiv.org/html/*',
      selector: 'figure.ltx_table',
      anchorSelector: ':scope > figcaption.ltx_caption, :scope > .ltx_caption',
      extractor: 'table',
      buttonLabel: isZh ? '解读表格' : 'Analyze Table',
      promptTemplate: isZh
        ? [
            '请结合表注与表格数据，用 {{targetLang}} 深度解读该论文实验/对比表格（严格基于表内数值，绝不编造数字）：',
            '【核心结论】用 1–2 句话总结这张表最想证明的观点。',
            '【最优表现与提升】指出主力方法、最强基线以及关键指标上的具体提升幅度。',
            '【消融与关键观察】用 2–4 条要点说明消融变化、权衡点或值得注意的反常/边界数据。',
          ].join('\n')
        : [
            'Analyze this research table in {{targetLang}} strictly grounded in the provided numbers (never invent figures):',
            '[Main Finding] 1–2 sentences summarizing what the table demonstrates.',
            '[Top Performers & Gains] Highlight the proposed method vs strongest baselines with exact deltas.',
            '[Ablations & Observations] 2–4 concise bullets on ablations, trade-offs, or notable edge cases.',
          ].join('\n'),
      builtIn: true,
    },
    {
      id: 'builtin-arxiv-paper-overview',
      name: isZh ? 'arXiv 论文速览' : 'arXiv Paper Overview',
      enabled: true,
      urlPattern: 'arxiv.org/html/*',
      selector: 'div.ltx_abstract',
      anchorSelector: ':scope > .ltx_title_abstract, :scope > .ltx_title',
      extractor: 'outline',
      buttonLabel: isZh ? '论文速览' : 'Paper Brief',
      promptTemplate: isZh
        ? [
            '请基于论文标题、摘要与全文目录，用 {{targetLang}} 生成一份结构化论文速读卡：',
            '【研究问题与痛点】现有方法卡在哪里、本文要解决什么问题。',
            '【核心思路】本文提出的关键方法或机制是什么。',
            '【主要结论与贡献】核心实验结果与价值。',
            '【阅读建议】结合章节目录，指出最值得精读的 2–3 个章节。',
          ].join('\n')
        : [
            'Produce a concise paper brief in {{targetLang}} from the title, abstract, and section outline:',
            '[Problem & Motivation] What gap or limitation this paper addresses.',
            '[Core Approach] The key method or insight proposed.',
            '[Main Results] Primary findings and contributions.',
            '[Reading Guide] Recommend the 2–3 highest-signal sections to read closely.',
          ].join('\n'),
      builtIn: true,
    },
    {
      id: 'builtin-arxiv-theorem-explain',
      name: isZh ? 'arXiv 定理 / 算法解读' : 'arXiv Theorem & Algorithm',
      enabled: true,
      urlPattern: 'arxiv.org/html/*',
      selector: 'div.ltx_theorem, div.ltx_proof, figure.ltx_float_algorithm',
      anchorSelector: ':scope > .ltx_title, :scope > figcaption.ltx_caption',
      extractor: 'text',
      buttonLabel: isZh ? '解读定理/算法' : 'Explain Math/Algo',
      promptTemplate: isZh
        ? [
            '请用 {{targetLang}} 清晰拆解以下论文定理、证明或算法伪代码（保留关键符号）：',
            '【核心结论 / 目标】一句话说明它在证明什么或计算什么。',
            '【直觉解释】用通俗的工程/直觉视角讲清楚背后的核心想法。',
            '【关键步骤与前提】列出 2–4 条关键假设、推导步骤或复杂度要点。',
          ].join('\n')
        : [
            'Explain this theorem, proof, or algorithm clearly in {{targetLang}} while preserving exact notation:',
            '[Goal / Statement] One-sentence summary of what is proved or computed.',
            '[Intuition] Plain-language intuition behind why it works.',
            '[Key Steps & Assumptions] 2–4 concise bullets covering assumptions, key steps, or complexity.',
          ].join('\n'),
      builtIn: true,
    },
  ];
}

export function createDefaultReadingHooksSettings(
  locale: 'zh-CN' | 'en' = getUiLocale(),
): ReadingHooksSettings {
  return {
    enabled: true,
    rules: createDefaultHookRules(locale),
    enableUserscriptBridge: false,
    userscriptBridgeDomains: ['arxiv.org'],
  };
}

export function sanitizeHookRule(raw: unknown, index = 0): ReadingHookRule | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Partial<ReadingHookRule>;
  const selector = typeof r.selector === 'string' ? r.selector.trim().slice(0, 400) : '';
  const promptTemplate =
    typeof r.promptTemplate === 'string' ? r.promptTemplate.trim().slice(0, 4000) : '';
  if (!selector || !promptTemplate) return null;

  const id =
    typeof r.id === 'string' && r.id.trim()
      ? r.id.trim().slice(0, 80)
      : `hook-${Date.now()}-${index}`;
  const name =
    typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 80) : `Hook ${index + 1}`;
  const urlPattern =
    typeof r.urlPattern === 'string' && r.urlPattern.trim()
      ? r.urlPattern.trim().slice(0, 300)
      : '*';
  const anchorSelector =
    typeof r.anchorSelector === 'string' && r.anchorSelector.trim()
      ? r.anchorSelector.trim().slice(0, 300)
      : undefined;
  const extractor: HookExtractorMode =
    typeof r.extractor === 'string' &&
    (HOOK_EXTRACTOR_MODES as readonly string[]).includes(r.extractor)
      ? (r.extractor as HookExtractorMode)
      : 'text';
  const buttonLabel =
    typeof r.buttonLabel === 'string' && r.buttonLabel.trim()
      ? r.buttonLabel.trim().slice(0, 32)
      : name.slice(0, 16);

  return {
    id,
    name,
    enabled: r.enabled !== false,
    urlPattern,
    selector,
    anchorSelector,
    extractor,
    buttonLabel,
    promptTemplate,
    builtIn: r.builtIn === true ? true : undefined,
  };
}

export function exportHookRulesJson(rules: readonly ReadingHookRule[]): string {
  const clean = rules.map((r) => ({
    name: r.name,
    enabled: r.enabled,
    urlPattern: r.urlPattern,
    selector: r.selector,
    ...(r.anchorSelector ? { anchorSelector: r.anchorSelector } : {}),
    extractor: r.extractor,
    buttonLabel: r.buttonLabel,
    promptTemplate: r.promptTemplate,
  }));
  return JSON.stringify({ schema: HOOK_TEMPLATE_SCHEMA, rules: clean }, null, 2);
}

export function parseHookRulesJson(rawJson: string): ReadingHookRule[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new SafeUserError(t('error.template.invalidJson'));
  }

  let list: unknown[];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (
    parsed &&
    typeof parsed === 'object' &&
    Array.isArray((parsed as { rules?: unknown }).rules)
  ) {
    list = (parsed as { rules: unknown[] }).rules;
  } else if (parsed && typeof parsed === 'object') {
    list = [parsed];
  } else {
    throw new SafeUserError(t('error.hooks.invalidShape'));
  }

  const now = Date.now();
  const out: ReadingHookRule[] = [];
  for (let i = 0; i < Math.min(list.length, MAX_READING_HOOK_RULES); i++) {
    const item = list[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rule = sanitizeHookRule(
      { ...(item as Record<string, unknown>), id: `imported-hook-${now}-${i}`, builtIn: false },
      i,
    );
    if (rule) out.push(rule);
  }
  if (out.length === 0) {
    throw new SafeUserError(t('error.hooks.noValidRule'));
  }
  return out;
}

export const USERSCRIPT_BRIDGE_SNIPPET = `// ==UserScript==
// @name         Juxta Paper Hook Example
// @match        https://arxiv.org/html/*
// @grant        none
// ==/UserScript==
(() => {
  // Option A: Register declarative button(s) handled by Juxta's floating UI
  const register = () => {
    window.dispatchEvent(new CustomEvent('juxta:register-hooks', {
      detail: {
        rules: [{
          id: 'us-arxiv-critique',
          name: '审稿人挑刺',
          selector: 'section.ltx_section',
          anchorSelector: ':scope > .ltx_title',
          extractor: 'section',
          buttonLabel: '审稿视角',
          promptTemplate: '请以顶会审稿人视角，用 {{targetLang}} 指出本节最关键的 3 个潜在局限或值得追问的实验问题：',
        }],
      },
    }));
  };
  window.addEventListener('juxta:bridge-ready', register);
  register();

  // Option B: Trigger Juxta directly from your own button click handler
  // btn.addEventListener('click', () => {
  //   window.dispatchEvent(new CustomEvent('juxta:run', {
  //     detail: {
  //       title: '自定义总结',
  //       heading: 'Section 3',
  //       prompt: '请用中文用 3 点总结以下实验细节：',
  //       text: customExtractedText,
  //       anchorRect: btn.getBoundingClientRect(),
  //     },
  //   }));
  // });
})();`;
