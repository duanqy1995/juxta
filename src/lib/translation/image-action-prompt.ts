import type { ChatMessage, ImageMimeType } from '@/lib/llm/protocols';
import { getLanguagePromptName } from '@/lib/settings/defaults';
import { filterRelevantGlossary, formatGlossaryPromptBlock } from '@/lib/translation/glossary';
import type { GlossaryEntry, ImageActionMode, TargetLanguage } from '@/types';

const MAX_TITLE_CHARS = 140;
const MAX_CAPTION_CHARS = 700;
const MAX_FALLBACK_TEXT_CHARS = 6000;

const SUMMARY_SECTIONS: Record<
  TargetLanguage,
  { conclusion: string; breakdown: string; terms: string }
> = {
  'zh-CN': {
    conclusion: '【一句话结论】',
    breakdown: '【结构与流程拆解】',
    terms: '【关键标签与术语对照】',
  },
  'zh-TW': {
    conclusion: '【一句話結論】',
    breakdown: '【結構與流程拆解】',
    terms: '【關鍵標籤與術語對照】',
  },
  en: {
    conclusion: '[One-Line Takeaway]',
    breakdown: '[Structure & Flow Breakdown]',
    terms: '[Key Labels & Terminology]',
  },
  ja: {
    conclusion: '【一言まとめ】',
    breakdown: '【構造・フローの解説】',
    terms: '【主要ラベル・用語対照】',
  },
  ko: {
    conclusion: '[한 줄 핵심 결론]',
    breakdown: '[구조 및 흐름 분석]',
    terms: '[주요 라벨 및 용어 대조]',
  },
  es: {
    conclusion: '[Conclusión en una línea]',
    breakdown: '[Estructura y flujo]',
    terms: '[Etiquetas y términos clave]',
  },
  fr: {
    conclusion: '[Conclusion en une phrase]',
    breakdown: '[Structure et flux]',
    terms: '[Étiquettes et termes clés]',
  },
  de: {
    conclusion: '[Kernaussage]',
    breakdown: '[Struktur & Ablauf]',
    terms: '[Wichtige Beschriftungen & Begriffe]',
  },
  'pt-BR': {
    conclusion: '[Resumo em uma frase]',
    breakdown: '[Estrutura e fluxo]',
    terms: '[Rótulos e termos-chave]',
  },
  ru: {
    conclusion: '[Главный вывод]',
    breakdown: '[Структура и ход процесса]',
    terms: '[Ключевые подписи и термины]',
  },
  it: {
    conclusion: '[Conclusione in una frase]',
    breakdown: '[Struttura e flusso]',
    terms: '[Etichette e termini chiave]',
  },
  ar: {
    conclusion: '[الخلاصة في سطر واحد]',
    breakdown: '[تحليل البنية والتدفق]',
    terms: '[التسميات والمصطلحات الرئيسية]',
  },
};

export interface ImageActionPromptInput {
  mode: ImageActionMode;
  targetLang: TargetLanguage;
  caption?: string;
  pageTitle?: string;
  glossary?: GlossaryEntry[];
}

export interface MultimodalImagePromptInput extends ImageActionPromptInput {
  image: {
    mimeType: ImageMimeType;
    data: string;
  };
}

export interface VectorFallbackPromptInput extends ImageActionPromptInput {
  fallbackText: string;
}

function clampSingleLine(raw: string | undefined, maxLen: number): string {
  if (!raw) return '';
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen).trimEnd()}…`;
}

function clampMultiline(raw: string | undefined, maxLen: number): string {
  if (!raw) return '';
  const cleaned = raw.replace(/\r\n/g, '\n').trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen).trimEnd()}…`;
}

function buildContextPrefix(pageTitle: string, caption: string): string {
  const lines: string[] = [];
  if (pageTitle) lines.push(`Document / Page title: ${pageTitle}`);
  if (caption) lines.push(`Nearby figure caption / alt text: ${caption}`);
  return lines.join('\n');
}

function buildSystemPrompt(
  mode: ImageActionMode,
  targetLang: TargetLanguage,
  glossaryBlock: string,
  vectorFallback: boolean,
): string {
  const langName = getLanguagePromptName(targetLang);
  const sections = SUMMARY_SECTIONS[targetLang] ?? SUMMARY_SECTIONS['zh-CN'];

  const sourceDesc = vectorFallback
    ? 'embedded text labels extracted from a cropped region of an academic PDF figure (no raster image was attached)'
    : 'an image/diagram from an academic paper, technical blog, or webpage';

  if (mode === 'summary') {
    const lines = [
      `You are an expert research paper and technical diagram reader. Analyze ${sourceDesc} and explain it clearly in ${langName}.`,
      'Rules:',
      '1. Ground every claim strictly in what is visible/extracted. Do NOT hallucinate numbers, arrows, or labels that are not present.',
      '2. Output clean, readable plain text using these exact section headers (no markdown code fences or ## headers):',
      `   ${sections.conclusion}`,
      '   (1–2 crisp sentences stating the core idea, comparison, or takeaway.)',
      `   ${sections.breakdown}`,
      '   (3–5 concise bullet points using "• " following the visual flow—e.g. left-to-right, top-to-bottom, or comparing panels/methods—explaining how the components work together.)',
      `   ${sections.terms}`,
      '   (Concise "• Original English term → accurate translation (brief role if helpful)" list for key in-figure labels, speech bubbles, metrics, or axes. Preserve math symbols, variables, and code identifiers accurately.)',
      '3. Keep it tight, high-signal, and scannable for an engineer or researcher.',
    ];
    if (glossaryBlock) lines.push('', glossaryBlock);
    return lines.join('\n');
  }

  const lines = [
    `You are a precise technical diagram translator. Extract and translate ALL visible text labels, headings, callouts, speech bubbles, legends, axis labels, and annotations from ${sourceDesc} into natural ${langName}.`,
    'Rules:',
    '1. Organize translations cleanly by visual region (e.g. Top / Left Panel / Right Panel / Upper vs. Lower Comparison / Chart & Legend / Bottom Captions) so the reader can map every label directly back to the original figure.',
    '2. Format short labels as "• Original → Translation", and longer speech bubbles or multi-sentence notes with their clear translation right beneath or after the region label.',
    '3. Preserve exact mathematical notation, variables (e.g. ε, ε′, A_t, O_t, Δ), numbers, and function/code signatures (e.g. search(item), list(item)) without corrupting them.',
    '4. Output clean plain text with simple bullets (no markdown code fences or filler preamble).',
  ];
  if (glossaryBlock) lines.push('', glossaryBlock);
  return lines.join('\n');
}

export function buildImageActionMessages(input: MultimodalImagePromptInput): ChatMessage[] {
  const pageTitle = clampSingleLine(input.pageTitle, MAX_TITLE_CHARS);
  const caption = clampSingleLine(input.caption, MAX_CAPTION_CHARS);
  const matchedGlossary = filterRelevantGlossary(input.glossary, [pageTitle, caption]);
  const glossaryBlock = formatGlossaryPromptBlock(matchedGlossary);
  const contextPrefix = buildContextPrefix(pageTitle, caption);

  const instruction =
    input.mode === 'summary'
      ? 'Analyze this figure and produce the structured summary.'
      : 'Extract and translate all visible text labels, callouts, and annotations in this figure by visual region.';

  const textPrompt = contextPrefix ? `${contextPrefix}\n\n${instruction}` : instruction;

  return [
    {
      role: 'system',
      content: buildSystemPrompt(input.mode, input.targetLang, glossaryBlock, false),
    },
    {
      role: 'user',
      content: [
        { type: 'text', text: textPrompt },
        {
          type: 'image',
          mimeType: input.image.mimeType,
          data: input.image.data,
        },
      ],
    },
  ];
}

export function buildVectorFallbackImageMessages(input: VectorFallbackPromptInput): ChatMessage[] {
  const pageTitle = clampSingleLine(input.pageTitle, MAX_TITLE_CHARS);
  const caption = clampSingleLine(input.caption, MAX_CAPTION_CHARS);
  const extracted = clampMultiline(input.fallbackText, MAX_FALLBACK_TEXT_CHARS);
  const matchedGlossary = filterRelevantGlossary(input.glossary, [pageTitle, caption, extracted]);
  const glossaryBlock = formatGlossaryPromptBlock(matchedGlossary);
  const contextPrefix = buildContextPrefix(pageTitle, caption);

  const instruction =
    input.mode === 'summary'
      ? 'Synthesize a structured figure summary from these extracted in-figure PDF text labels (note any visual relations that cannot be inferred from text alone only if critical).'
      : 'Translate all of these extracted in-figure PDF text labels cleanly, preserving original terminology and math/code identifiers.';

  const parts = [
    ...(contextPrefix ? [contextPrefix] : []),
    instruction,
    '',
    'Extracted text inside figure region:',
    extracted,
  ];

  return [
    {
      role: 'system',
      content: buildSystemPrompt(input.mode, input.targetLang, glossaryBlock, true),
    },
    {
      role: 'user',
      content: parts.join('\n'),
    },
  ];
}
