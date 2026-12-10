import { normalizeHostname } from '@/lib/settings/storage';
import type { HookExtractorMode } from '@/types';

const MAX_EXTRACTED_CHARS = 18_000;
const SKIP_EXTRACTOR_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'SVG',
  'CANVAS',
  'IFRAME',
  'BUTTON',
  'INPUT',
  'SELECT',
  'TEXTAREA',
]);
const BLOCK_BREAK_TAGS = new Set([
  'P',
  'DIV',
  'SECTION',
  'ARTICLE',
  'LI',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'BLOCKQUOTE',
  'FIGCAPTION',
  'TR',
  'DT',
  'DD',
  'PRE',
]);

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Match a URL against comma/newline-separated wildcard patterns such as:
 * - `*`
 * - `arxiv.org/html/*`
 * - `*.github.com/*`
 * - `https://openreview.net/forum*`
 */
export function matchesHookUrlPattern(rawPattern: string, href: string): boolean {
  const patterns = rawPattern
    .split(/[\n,]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (patterns.length === 0) return false;

  let parsed: URL;
  try {
    parsed = new URL(href);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;

  const host = normalizeHostname(parsed.hostname);
  const hostPath = `${host}${parsed.pathname}`;

  for (const pat of patterns) {
    if (pat === '*' || pat === '*/*') return true;
    const cleaned = pat
      .replace(/^https?:\/\//i, '')
      .replace(/^www\./i, '')
      .split(/[?#]/)[0]
      .trim();
    if (!cleaned) continue;

    // Bare domain pattern (e.g. `arxiv.org` or `*.arxiv.org`) matches all paths on that domain
    const effectivePattern = cleaned.includes('/') ? cleaned : `${cleaned}/*`;
    const regexStr = `^${effectivePattern
      .split('*')
      .map(escapeRegex)
      .join('.*')}$`;
    try {
      const re = new RegExp(regexStr, 'i');
      if (re.test(hostPath) || (!cleaned.includes('/') && re.test(`${host}/`))) {
        return true;
      }
    } catch {
      // ignore invalid pattern
    }
  }
  return false;
}

/** Check whether a page hostname is allowed to use the opt-in Userscript bridge (`juxta:run`). */
export function isDomainAllowedForBridge(
  hostname: string,
  allowedDomains: readonly string[],
): boolean {
  const cleanHost = normalizeHostname(hostname);
  if (!cleanHost || allowedDomains.length === 0) return false;
  for (const raw of allowedDomains) {
    const entry = normalizeHostname(raw.replace(/^https?:\/\//i, '').split('/')[0]);
    if (!entry) continue;
    if (entry === '*') return true;
    if (entry.startsWith('*.')) {
      const suffix = entry.slice(2);
      if (cleanHost === suffix || cleanHost.endsWith(`.${suffix}`)) return true;
    } else if (cleanHost === entry || cleanHost.endsWith(`.${entry}`)) {
      return true;
    }
  }
  return false;
}

function getMathLatex(el: Element): string {
  const alt = el.getAttribute('alttext')?.trim();
  if (alt) return alt;
  const ann = el.querySelector('annotation[encoding="application/x-tex"], annotation');
  const annText = ann?.textContent?.trim();
  if (annText) return annText;
  return (el.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function isDisplayMath(el: Element): boolean {
  const display = el.getAttribute('display');
  if (display === 'block') return true;
  return Boolean(el.closest('.ltx_equation, .ltx_equationgroup, .katex-display, mjx-container[display="true"]'));
}

function shouldSkipExtractorNode(el: Element, extraExclude?: string): boolean {
  if (
    el.hasAttribute('data-juxta-ui') ||
    el.hasAttribute('data-juxta-trans') ||
    el.hasAttribute('data-juxta-ignore')
  ) {
    return true;
  }
  if (SKIP_EXTRACTOR_TAGS.has(el.tagName.toUpperCase())) return true;
  if (el.getAttribute('aria-hidden') === 'true') return true;
  if (el.classList.contains('ltx_bibliography') || el.classList.contains('ltx_page_navbar')) {
    return true;
  }
  if (extraExclude) {
    try {
      if (el.matches(extraExclude)) return true;
    } catch {
      // ignore invalid selector
    }
  }
  return false;
}

/**
 * Extract readable text from an element while preserving LaTeX equations (`<math alttext="...">`,
 * KaTeX `<annotation>`) and cleanly skipping Juxta's own injected bilingual translations & UI pills.
 */
export function extractCleanTextWithLatex(
  root: Element,
  options?: { excludeSelector?: string; maxChars?: number },
): string {
  const parts: string[] = [];
  const maxChars = options?.maxChars ?? MAX_EXTRACTED_CHARS;
  let approxLen = 0;

  const push = (str: string) => {
    if (!str || approxLen > maxChars + 400) return;
    parts.push(str);
    approxLen += str.length;
  };

  const walk = (node: Node) => {
    if (approxLen > maxChars + 400) return;
    if (node.nodeType === Node.TEXT_NODE) {
      push(node.textContent ?? '');
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    if (shouldSkipExtractorNode(el, options?.excludeSelector)) return;

    const tag = el.tagName.toUpperCase();
    if (tag === 'MATH' || el.classList.contains('katex') || tag === 'MJX-CONTAINER') {
      const tex = getMathLatex(el);
      if (tex) {
        push(isDisplayMath(el) ? `\n$$${tex}$$\n` : ` $${tex}$ `);
      }
      return;
    }
    if (tag === 'BR') {
      push('\n');
      return;
    }
    if (tag === 'TABLE') {
      const { markdown } = extractTableAsMarkdown(el);
      if (markdown) push(`\n${markdown}\n`);
      return;
    }

    const isBlock = BLOCK_BREAK_TAGS.has(tag);
    if (isBlock) push('\n');
    for (const child of el.childNodes) {
      walk(child);
    }
    if (isBlock) push('\n');
  };

  walk(root);

  const normalized = parts
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (normalized.length <= maxChars) return normalized;
  return `${normalized.slice(0, maxChars).trimEnd()}\n…[truncated]`;
}

/**
 * Serialize an HTML `<table>` (or enclosing `<figure class="ltx_table">`) into a clean Markdown
 * table while preserving LaTeX cells and expanding `colspan` / `rowspan`.
 */
export function extractTableAsMarkdown(root: Element): {
  markdown: string;
  caption: string;
  rowCount: number;
  colCount: number;
} {
  const table = root.tagName.toUpperCase() === 'TABLE' ? root : root.querySelector('table');
  const capEl =
    root.querySelector('figcaption.ltx_caption, figcaption, caption, .ltx_caption') ??
    table?.querySelector('caption');
  const caption = capEl ? extractCleanTextWithLatex(capEl, { maxChars: 800 }).replace(/\s+/g, ' ') : '';

  if (!table) {
    const fallback = extractCleanTextWithLatex(root, { maxChars: MAX_EXTRACTED_CHARS });
    return { markdown: fallback, caption, rowCount: 0, colCount: 0 };
  }

  const rows = Array.from(table.querySelectorAll('tr'));
  const grid: string[][] = [];

  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const tr = rows[rIdx];
    if (!grid[rIdx]) grid[rIdx] = [];
    const cells = Array.from(tr.children).filter(
      (c) => c.tagName.toUpperCase() === 'TD' || c.tagName.toUpperCase() === 'TH',
    );
    let col = 0;
    for (const cell of cells) {
      while (grid[rIdx][col] !== undefined) col++;
      const text = extractCleanTextWithLatex(cell, { maxChars: 400 })
        .replace(/\s+/g, ' ')
        .replace(/\|/g, '\\|')
        .trim();
      const colspan = Math.max(1, Math.min(20, Number(cell.getAttribute('colspan')) || 1));
      const rowspan = Math.max(1, Math.min(20, Number(cell.getAttribute('rowspan')) || 1));
      for (let dr = 0; dr < rowspan; dr++) {
        if (!grid[rIdx + dr]) grid[rIdx + dr] = [];
        for (let dc = 0; dc < colspan; dc++) {
          grid[rIdx + dr][col + dc] = dr === 0 && dc === 0 ? text : '';
        }
      }
      col += colspan;
    }
  }

  const nonEmptyRows = grid.filter((row) => row.some((cell) => cell && cell.trim().length > 0));
  if (nonEmptyRows.length === 0) {
    return { markdown: '', caption, rowCount: 0, colCount: 0 };
  }

  const colCount = Math.max(...nonEmptyRows.map((r) => r.length));
  const formatRow = (row: string[]) =>
    `| ${Array.from({ length: colCount }, (_, i) => row[i] ?? '').join(' | ')} |`;

  const lines: string[] = [
    formatRow(nonEmptyRows[0]),
    `| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`,
    ...nonEmptyRows.slice(1).map(formatRow),
  ];

  let markdown = lines.join('\n');
  if (markdown.length > MAX_EXTRACTED_CHARS) {
    markdown = `${markdown.slice(0, MAX_EXTRACTED_CHARS).trimEnd()}\n…[truncated]`;
  }

  return { markdown, caption, rowCount: nonEmptyRows.length, colCount };
}

/** Extract paper title, abstract text, and full section outline for the Paper Brief hook. */
export function extractPaperOutline(
  abstractEl: Element,
  doc: Document,
): { text: string; title: string; heading: string } {
  const titleEl = doc.querySelector('h1.ltx_title_document, h1.title, article h1, main h1, h1');
  const title = titleEl
    ? extractCleanTextWithLatex(titleEl, { maxChars: 240 }).replace(/\s+/g, ' ')
    : doc.title || '';

  const abstractText = extractCleanTextWithLatex(abstractEl, { maxChars: 4500 });

  const headingEls = Array.from(
    doc.querySelectorAll('section.ltx_section > .ltx_title, section.ltx_subsection > .ltx_title, article h2, main h2'),
  );
  const outlineItems: string[] = [];
  for (const h of headingEls) {
    if (h.closest('[data-juxta-ui], .ltx_bibliography, nav')) continue;
    const hText = extractCleanTextWithLatex(h, { maxChars: 140 }).replace(/\s+/g, ' ').trim();
    if (!hText) continue;
    const isSub = h.closest('section.ltx_subsection') !== null;
    outlineItems.push(`${isSub ? '  - ' : '- '}${hText}`);
    if (outlineItems.length >= 40) break;
  }

  const parts = [`Abstract:\n${abstractText}`];
  if (outlineItems.length > 0) {
    parts.push(`Paper Section Outline:\n${outlineItems.join('\n')}`);
  }
  return {
    text: parts.join('\n\n'),
    title,
    heading: 'Abstract & Paper Outline',
  };
}

export interface ExtractedHookPayload {
  text: string;
  title: string;
  heading: string;
  caption: string;
  metaLabel: string;
}

/** Dispatch content extraction for a matched DOM element based on the rule's `extractor` mode. */
export function extractHookPayload(
  target: Element,
  extractor: HookExtractorMode,
  doc: Document,
): ExtractedHookPayload {
  const pageTitleEl = doc.querySelector('h1.ltx_title_document, h1.title');
  const title =
    (pageTitleEl
      ? extractCleanTextWithLatex(pageTitleEl, { maxChars: 200 }).replace(/\s+/g, ' ')
      : '') ||
    doc.title ||
    '';

  if (extractor === 'table') {
    const { markdown, caption, rowCount, colCount } = extractTableAsMarkdown(target);
    const heading = caption ? caption.slice(0, 80) : 'Table';
    const metaLabel =
      rowCount > 0 ? `${rowCount} × ${colCount} · ${markdown.length} chars` : `${markdown.length} chars`;
    return { text: markdown, title, heading, caption, metaLabel };
  }

  if (extractor === 'outline') {
    const outline = extractPaperOutline(target, doc);
    return {
      text: outline.text,
      title: outline.title || title,
      heading: outline.heading,
      caption: '',
      metaLabel: `${outline.text.length} chars`,
    };
  }

  const headingEl = target.querySelector(
    ':scope > .ltx_title, :scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > figcaption',
  );
  const heading = headingEl
    ? extractCleanTextWithLatex(headingEl, { maxChars: 160 }).replace(/\s+/g, ' ').trim()
    : '';
  const captionEl = target.querySelector(':scope > figcaption, :scope > .ltx_caption');
  const caption = captionEl
    ? extractCleanTextWithLatex(captionEl, { maxChars: 500 }).replace(/\s+/g, ' ').trim()
    : '';

  const text = extractCleanTextWithLatex(target, { maxChars: MAX_EXTRACTED_CHARS });
  return {
    text,
    title,
    heading,
    caption,
    metaLabel: `${text.length} chars`,
  };
}

/** Single-pass placeholder substitution for user-defined Hook prompt templates. */
export function renderHookPromptTemplate(
  template: string,
  vars: {
    text: string;
    title: string;
    heading: string;
    caption: string;
    targetLang: string;
  },
): { instruction: string; embedsText: boolean } {
  const map: Record<string, string> = {
    text: vars.text,
    title: vars.title,
    heading: vars.heading,
    caption: vars.caption,
    targetLang: vars.targetLang,
  };
  let embedsText = false;
  const instruction = template.replace(/\{\{\s*(text|title|heading|caption|targetLang)\s*\}\}/g, (_, key: string) => {
    if (key === 'text') embedsText = true;
    return map[key] ?? '';
  });
  return { instruction: instruction.trim(), embedsText };
}
