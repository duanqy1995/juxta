import {
  isTriviallyIdenticalTranslation,
  looksLikeNonEnglishLatin,
  shouldTranslateText,
  stripInlinePlaceholders,
} from '@/lib/page/language';
import {
  buildTranslatedFragment,
  isProtectedInlineElement,
  isSafeLinkHref,
  safeCloneProtectedElement,
  type PreservedLinkMeta,
} from '@/lib/page/placeholders';
import { matchSiteRule, type SiteRule } from '@/lib/page/site-rules';
import type { TargetLanguage } from '@/types';

export {
  buildTranslatedFragment,
  isTriviallyIdenticalTranslation,
  looksLikeNonEnglishLatin,
  shouldTranslateText,
  stripInlinePlaceholders,
  type PreservedLinkMeta,
};

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'IFRAME',
  'SVG',
  'CANVAS',
  'MATH',
  'CODE',
  'PRE',
  'KBD',
  'SAMP',
  'VAR',
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'OPTION',
  'BUTTON',
  'AUDIO',
  'VIDEO',
  'OBJECT',
  'EMBED',
  'HEAD',
  'META',
  'LINK',
  'TITLE',
  'TIME',
  'RELATIVE-TIME',
]);

const SKIP_ROLES = new Set([
  'menu',
  'menubar',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'toolbar',
  'tablist',
  'tab',
  'combobox',
  'listbox',
  'option',
  'switch',
  'checkbox',
  'radio',
  'slider',
  'progressbar',
]);

const RICH_PROSE_DESCENDANT_SELECTOR =
  'article, p, h1, h2, h3, h4, h5, h6, ul, ol, blockquote, table';

const PRIMARY_BLOCK_TAGS = new Set([
  'P',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'LI',
  'BLOCKQUOTE',
  'FIGCAPTION',
  'DD',
  'DT',
  'TD',
  'TH',
  'SUMMARY',
  'CAPTION',
]);

const FALLBACK_CONTAINER_TAGS = new Set(['DIV', 'SECTION', 'ARTICLE', 'MAIN']);

const BLOCK_LEVEL_TAGS = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'CAPTION', 'CENTER', 'DD', 'DETAILS', 'DIALOG', 'DIV',
  'DL', 'DT', 'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'HEADER', 'HGROUP', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'SUMMARY', 'TABLE',
  'TBODY', 'TD', 'TFOOT', 'TH', 'THEAD', 'TR', 'UL',
]);

const SHELL_ALWAYS_SELECTOR =
  'nav, [role="navigation"], [role="menu"], [role="menubar"], [role="tablist"], [role="toolbar"], [role="search"]';
const SHELL_OUTSIDE_CONTENT_SELECTOR =
  'header, footer, aside, [role="banner"], [role="contentinfo"], [role="complementary"]';
const CONTENT_ROOT_SELECTOR = 'article, main, [role="main"], [role="article"]';

const INLINE_DISPLAY_VALUES = new Set([
  'inline',
  'inline-block',
  'inline-flex',
  'inline-grid',
  'contents',
]);

const SR_ONLY_CLASS_REGEX =
  /\b(sr-only|sr_only|visually-hidden|visuallyhidden|screen-reader-text|screen-reader-only|u-hiddenVisually|a11y-hidden|hidden-visually|assistive-text|offscreen)\b/i;

export interface ExtractedBlock {
  element: HTMLElement;
  text: string;
  placeholders: Map<string, HTMLElement>;
  links: Map<string, PreservedLinkMeta>;
}

function isEditableElement(el: Element): boolean {
  return (
    el instanceof HTMLElement &&
    (el.isContentEditable ||
      (el.hasAttribute('contenteditable') && el.getAttribute('contenteditable') !== 'false'))
  );
}

function parseCssPx(value: string | undefined): number {
  if (!value || value === 'auto' || value === 'none' || value === 'normal') return 0;
  const match = /^(\d+(?:\.\d+)?)px$/i.exec(value.trim());
  return match ? Number(match[1]) : 0;
}

function hasVisibleBackgroundOrBorder(style: CSSStyleDeclaration): boolean {
  const bg = style.backgroundColor?.trim().toLowerCase() ?? '';
  const hasBg =
    Boolean(bg) &&
    bg !== 'transparent' &&
    bg !== 'rgba(0, 0, 0, 0)' &&
    bg !== 'rgba(0,0,0,0)';
  if (hasBg) return true;
  const topW = parseCssPx(style.borderTopWidth);
  const bottomW = parseCssPx(style.borderBottomWidth);
  const borderStyle = style.borderTopStyle?.trim().toLowerCase() ?? style.borderStyle?.trim().toLowerCase() ?? '';
  return (topW > 0 || bottomW > 0) && borderStyle !== 'none' && borderStyle !== 'hidden';
}

function hasControlPillRadius(style: CSSStyleDeclaration): boolean {
  const r = style.borderRadius?.trim() || style.borderTopLeftRadius?.trim() || '';
  if (!r || r === '0' || r === '0px') return false;
  if (r.includes('%')) return true;
  return parseCssPx(r.split(/\s+/)[0]) >= 4;
}

function hasHiddenOrControlSemantics(el: Element): boolean {
  if (isEditableElement(el)) return true;
  if (el.getAttribute('aria-hidden') === 'true') return true;
  const role = el.getAttribute('role')?.toLowerCase();
  if (role && SKIP_ROLES.has(role)) return true;
  const hasPopup = el.getAttribute('aria-haspopup')?.toLowerCase();
  if (role === 'button' || (hasPopup && hasPopup !== 'false')) {
    // Skip button / dropdown trigger widgets, while still allowing huge clickable article cards
    // that wrap <p>/<h1-h6>/<article> prose inside a role="button" container.
    const textLen = (el.textContent ?? '').replace(/\s+/g, ' ').trim().length;
    if (textLen <= 80 && !el.querySelector(RICH_PROSE_DESCENDANT_SELECTOR)) {
      return true;
    }
  }
  if (el instanceof HTMLElement && el.hidden) return true;
  const cls = typeof el.className === 'string' ? el.className : '';
  return Boolean(cls && SR_ONLY_CLASS_REGEX.test(cls));
}

/**
 * Detect same-page anchor nodes inside `<figure>` diagrams (e.g. clickable training-stage boxes
 * linking to `#pretraining` or `#supervised-finetuning-sft`). These are diagram content labels,
 * not app/toolbar pill buttons or navigation link clusters.
 */
function isFigureAnchorNode(el: HTMLElement): boolean {
  if (el.tagName.toUpperCase() !== 'A') return false;
  const href = el.getAttribute('href')?.trim() ?? '';
  return href.startsWith('#') && Boolean(el.closest('figure'));
}

/**
 * Detect custom UI controls built with `<div>` or button-styled `<a>` (e.g. React/Arco/Antd
 * fixed-height pill buttons like `Export`, `Create new API key`, `API Key Usage` and custom
 * dropdown triggers like `Time | Last 30 days ⌄`, `Project | All ⌄`) that omit native `<button>`/`<select>`.
 * Skipping them matches native `<button>`/`<select>` handling and prevents bilingual text from
 * overflowing fixed-height rounded pills or spilling light text onto white backgrounds.
 */
function isCustomInteractiveControl(el: HTMLElement): boolean {
  const tag = el.tagName.toUpperCase();
  if (tag !== 'DIV' && tag !== 'A') return false;
  if (isFigureAnchorNode(el)) return false;
  const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  if (!text || text.length > 60) return false;
  if (el.querySelector(RICH_PROSE_DESCENDANT_SELECTOR)) return false;

  if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return false;
  }
  const style = window.getComputedStyle(el);
  const tabIndexAttr = el.getAttribute('tabindex');
  const isFocusableControl = tabIndexAttr !== null && tabIndexAttr !== '-1';
  const isInteractive = tag === 'A' || style.cursor === 'pointer' || isFocusableControl;
  if (!isInteractive) return false;

  const rectHeight = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect().height : 0;
  const cssHeight =
    parseCssPx(style.height) || parseCssPx(style.maxHeight) || parseCssPx(style.minHeight);
  const effectiveHeight = rectHeight > 0 ? rectHeight : cssHeight;
  const isCompactSingleLine = effectiveHeight > 0 && effectiveHeight <= 52;
  if (!isCompactSingleLine) return false;

  const hasChrome = hasVisibleBackgroundOrBorder(style) && hasControlPillRadius(style);
  if (hasChrome) {
    // Button-styled <a> (e.g. "API Key Usage" pill) vs normal text link:
    // require explicit flex/inline-block/inline-flex button display or explicit height for <a>.
    if (tag === 'A') {
      return (
        style.display !== 'inline' &&
        text.length <= 40
      );
    }
    return true;
  }

  // Borderless dropdown trigger (e.g. flex row with short text + chevron <svg>)
  if (
    tag === 'DIV' &&
    (style.display === 'flex' || style.display === 'inline-flex') &&
    !style.flexDirection.startsWith('column') &&
    Boolean(el.querySelector('svg'))
  ) {
    return true;
  }

  return false;
}

export function shouldSkipElement(el: Element): boolean {
  if (SKIP_TAGS.has(el.tagName.toUpperCase())) return true;
  if (
    el.hasAttribute('data-juxta-trans') ||
    el.hasAttribute('data-juxta-ui') ||
    el.hasAttribute('data-juxta-ignore')
  ) {
    return true;
  }
  if (el.getAttribute('translate') === 'no' || el.classList.contains('notranslate')) {
    return true;
  }
  return hasHiddenOrControlSemantics(el);
}

function isVisibleElement(el: HTMLElement): boolean {
  if (el.hidden) return false;
  if (el.style.display === 'none' || el.style.visibility === 'hidden') {
    return false;
  }
  if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return true;
  }
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') {
    return false;
  }
  if (
    style.overflow === 'hidden' &&
    (style.width === '1px' || style.height === '1px')
  ) {
    return false;
  }
  if (
    style.clip === 'rect(0px, 0px, 0px, 0px)' ||
    style.clip === 'rect(1px, 1px, 1px, 1px)'
  ) {
    return false;
  }
  return true;
}

function isInlineDisplayElement(el: Element): boolean {
  if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return false;
  }
  return INLINE_DISPLAY_VALUES.has(window.getComputedStyle(el).display);
}

function isDisplayContentsElement(el: Element): boolean {
  if (el instanceof HTMLElement && el.style.display === 'contents') return true;
  if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return false;
  }
  return window.getComputedStyle(el).display === 'contents';
}

export function extractTextWithPlaceholders(root: HTMLElement): {
  text: string;
  placeholders: Map<string, HTMLElement>;
  links: Map<string, PreservedLinkMeta>;
} {
  const placeholders = new Map<string, HTMLElement>();
  const links = new Map<string, PreservedLinkMeta>();
  const parts: string[] = [];
  let codeCounter = 0;
  let linkCounter = 0;
  let pendingSpace = false;

  const appendChunk = (chunk: string, forceNoSpaceCheck = false) => {
    if (!chunk) return;
    if (pendingSpace && !forceNoSpaceCheck) {
      const trimmedStart = chunk.trimStart();
      if (
        trimmedStart.length > 0 &&
        !/^[,.;:!?)\]}'"’”]/.test(trimmedStart) &&
        parts.length > 0 &&
        !/\s$/.test(parts[parts.length - 1])
      ) {
        parts.push(' ');
      }
      pendingSpace = false;
    } else if (pendingSpace && forceNoSpaceCheck) {
      if (parts.length > 0 && !/\s$/.test(parts[parts.length - 1])) {
        parts.push(' ');
      }
      pendingSpace = false;
    }
    parts.push(chunk);
  };

  const isFlexOrGridContainer = (el: Element): boolean => {
    if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
      return false;
    }
    const d = window.getComputedStyle(el).display;
    return d === 'flex' || d === 'inline-flex' || d === 'grid' || d === 'inline-grid';
  };

  const isVisuallySeparatedInlineBox = (el: Element): boolean => {
    if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
      return false;
    }
    const style = window.getComputedStyle(el);
    const d = style.display;
    if (d === 'block' || d === 'flex' || d === 'grid' || d === 'inline-flex' || d === 'inline-grid') {
      return true;
    }
    if (d === 'inline-block') {
      return (
        hasVisibleBackgroundOrBorder(style) ||
        parseCssPx(style.marginLeft) >= 2 ||
        parseCssPx(style.marginRight) >= 2 ||
        parseCssPx(style.paddingLeft) >= 3 ||
        parseCssPx(style.paddingRight) >= 3
      );
    }
    return false;
  };

  const preservesNewlines = (el: Element | null): boolean => {
    if (!el) return false;
    const ws =
      el.isConnected && typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
        ? window.getComputedStyle(el).whiteSpace
        : el instanceof HTMLElement
          ? el.style?.whiteSpace ?? ''
          : '';
    return ws === 'pre-wrap' || ws === 'pre-line' || ws === 'break-spaces';
  };

  const emitLineBreak = () => {
    pendingSpace = false;
    while (parts.length > 0 && /^[ \t]+$/.test(parts[parts.length - 1])) {
      parts.pop();
    }
    parts.push('\n');
  };

  const walk = (
    node: Node,
    insideLink: boolean,
    parentIsFlexOrGrid: boolean,
    keepNewlines: boolean,
  ) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const raw = node.textContent ?? '';
      appendChunk(keepNewlines ? raw.replace(/\r\n?/g, '\n') : raw.replace(/\r?\n/g, ' '));
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;

    if (
      el.hasAttribute('data-juxta-trans') ||
      el.hasAttribute('data-juxta-ui') ||
      el.hasAttribute('data-juxta-ignore')
    ) {
      return;
    }

    const upperTag = el.tagName.toUpperCase();
    if (upperTag === 'BR') {
      emitLineBreak();
      return;
    }

    if (isProtectedInlineElement(el) && el instanceof HTMLElement) {
      if (hasHiddenOrControlSemantics(el) || !isVisibleElement(el)) return;
      const token = `{{C${codeCounter++}}}`;
      placeholders.set(token, safeCloneProtectedElement(el));
      appendChunk(token, true);
      if (parentIsFlexOrGrid) pendingSpace = true;
      return;
    }

    if (shouldSkipElement(el)) return;

    if (upperTag === 'A' && /^[\s¶#§🔗]*$/u.test(el.textContent ?? '') && !el.querySelector('img, svg')) {
      return;
    }

    const separatedByBox = parentIsFlexOrGrid || isVisuallySeparatedInlineBox(el);
    const childKeepNewlines = keepNewlines || preservesNewlines(el);

    if (upperTag === 'A' && !insideLink) {
      const safeHref = isSafeLinkHref(el.getAttribute('href'));
      const linkText = (el.textContent ?? '').trim();
      if (safeHref && linkText.length > 0) {
        if (
          (/^[@#][\w.-]{1,50}$/.test(linkText) ||
            /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(linkText)) &&
          el instanceof HTMLElement
        ) {
          const token = `{{C${codeCounter++}}}`;
          placeholders.set(token, safeCloneProtectedElement(el));
          appendChunk(token, true);
          if (separatedByBox) pendingSpace = true;
          return;
        }

        if (separatedByBox) pendingSpace = true;
        const linkId = String(linkCounter++);
        const isPlainLink =
          typeof window !== 'undefined' &&
          typeof window.getComputedStyle === 'function' &&
          window.getComputedStyle(el).textDecorationLine === 'none';
        links.set(linkId, {
          href: safeHref,
          target: el.getAttribute('target') ?? undefined,
          rel: el.getAttribute('rel') ?? undefined,
          title: el.getAttribute('title') ?? undefined,
          plain: isPlainLink || undefined,
        });
        appendChunk(`{{L${linkId}}}`, true);
        const childFlexOrGrid = isFlexOrGridContainer(el);
        for (const child of Array.from(el.childNodes)) {
          walk(child, true, childFlexOrGrid, childKeepNewlines);
        }
        pendingSpace = false;
        parts.push(`{{/L${linkId}}}`);
        if (separatedByBox) pendingSpace = true;
        return;
      }
    }

    const isBlock = BLOCK_LEVEL_TAGS.has(upperTag);
    if (isBlock) {
      pendingSpace = false;
      parts.push(' ');
    } else if (separatedByBox) {
      pendingSpace = true;
    }
    const childFlexOrGrid = isFlexOrGridContainer(el);
    for (const child of Array.from(el.childNodes)) {
      walk(child, insideLink, childFlexOrGrid, childKeepNewlines);
    }
    if (isBlock) {
      pendingSpace = false;
      parts.push(' ');
    } else if (separatedByBox) {
      pendingSpace = true;
    }
  };

  const rootIsLink = root.tagName.toUpperCase() === 'A';
  const rootIsFlexOrGrid = isFlexOrGridContainer(root);
  const rootKeepNewlines = preservesNewlines(root);
  for (const child of Array.from(root.childNodes)) {
    walk(child, rootIsLink, rootIsFlexOrGrid, rootKeepNewlines);
  }

  const normalized = parts
    .join('')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { text: normalized, placeholders, links };
}

function hasTranslatableBlockDescendant(el: HTMLElement): boolean {
  const children = el.querySelectorAll(
    'p, h1, h2, h3, h4, h5, h6, li, blockquote, figcaption, dd, dt, td, th, summary',
  );
  for (const child of Array.from(children)) {
    if (shouldSkipElement(child)) continue;
    if ((child.textContent ?? '').trim().length >= 2) return true;
  }
  return false;
}

function hasBlockLevelFallbackDescendant(el: HTMLElement): boolean {
  const descendants = el.querySelectorAll('div, section, article, main');
  for (const child of Array.from(descendants)) {
    if (shouldSkipElement(child) || isInlineDisplayElement(child)) continue;
    if ((child.textContent ?? '').trim().length >= 2) return true;
  }
  return false;
}

function isInIgnoredLandmark(el: HTMLElement): boolean {
  if (el.closest(SHELL_ALWAYS_SELECTOR)) return true;
  const shell = el.closest(SHELL_OUTSIDE_CONTENT_SELECTOR);
  if (!shell) return false;
  const contentRoot = shell.closest(CONTENT_ROOT_SELECTOR);
  if (!contentRoot) return true;
  if (shell.matches('footer, [role="contentinfo"]')) {
    return (el.textContent ?? '').trim().length < 45;
  }
  return false;
}

const BLOCK_DESCENDANT_SELECTOR = Array.from(BLOCK_LEVEL_TAGS)
  .map((tag) => tag.toLowerCase())
  .join(', ');

function isInlineRunBreaker(el: Element): boolean {
  const upper = el.tagName.toUpperCase();
  if (BLOCK_LEVEL_TAGS.has(upper) || SKIP_TAGS.has(upper)) return true;
  if (
    el.hasAttribute('data-juxta-para') ||
    el.hasAttribute('data-juxta-trans') ||
    el.hasAttribute('data-juxta-ui')
  ) {
    return true;
  }
  return Boolean(el.firstElementChild && el.querySelector(BLOCK_DESCENDANT_SELECTOR));
}

function isIgnorableRunEdge(node: Node): boolean {
  if (node.nodeType === Node.TEXT_NODE) return !(node.textContent ?? '').trim();
  return (node as Element).tagName.toUpperCase() === 'BR';
}

function collectInlineRuns(container: Element): Node[][] {
  const runs: Node[][] = [];
  let current: Node[] = [];
  let brCount = 0;
  const flush = () => {
    while (current.length && isIgnorableRunEdge(current[0])) current.shift();
    while (current.length && isIgnorableRunEdge(current[current.length - 1])) current.pop();
    if (current.length) runs.push(current);
    current = [];
  };

  for (const node of Array.from(container.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      if ((node.textContent ?? '').trim()) brCount = 0;
      current.push(node);
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const child = node as Element;
    if (child.tagName.toUpperCase() === 'BR') {
      brCount++;
      if (brCount >= 2) {
        flush();
        brCount = 0;
      } else {
        current.push(child);
      }
      continue;
    }
    if (isInlineRunBreaker(child)) {
      flush();
      brCount = 0;
      continue;
    }
    brCount = 0;
    current.push(child);
  }
  flush();
  return runs;
}

function runLinkDensity(run: Node[]): number {
  let total = 0;
  let linked = 0;
  for (const node of run) {
    const len = (node.textContent ?? '').trim().length;
    total += len;
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as Element;
      if (el.tagName.toUpperCase() === 'A') linked += len;
      else el.querySelectorAll('a').forEach((a) => (linked += (a.textContent ?? '').trim().length));
    }
  }
  return total ? linked / total : 0;
}

function isFrameworkManagedContainer(el: HTMLElement): boolean {
  let cur: HTMLElement | null = el;
  let depth = 0;
  while (cur && depth < 4) {
    for (const key of Object.keys(cur)) {
      if (
        key.startsWith('__reactFiber$') ||
        key.startsWith('__reactProps$') ||
        key.startsWith('__reactContainer$') ||
        key === '__vueParentComponent' ||
        key === '__vnode' ||
        key === '__vue__'
      ) {
        return true;
      }
    }
    cur = cur.parentElement;
    depth++;
  }
  return false;
}

function extractInlineRunBlocks(
  container: HTMLElement,
  targetLang: TargetLanguage,
): ExtractedBlock[] {
  if (isFrameworkManagedContainer(container)) return [];
  const blocks: ExtractedBlock[] = [];
  const doc = container.ownerDocument;
  for (const run of collectInlineRuns(container)) {
    const hasDirectText = run.some(
      (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim().length >= 2,
    );
    if (!hasDirectText || runLinkDensity(run) > 0.7) continue;

    const probe = doc.createElement('span');
    for (const node of run) probe.appendChild(node.cloneNode(true));
    const { text, placeholders, links } = extractTextWithPlaceholders(probe);
    if (stripInlinePlaceholders(text).trim().length < 15 || !shouldTranslateText(text, targetLang)) {
      continue;
    }

    const wrapper = doc.createElement('span');
    wrapper.setAttribute('data-juxta-para', '1');
    wrapper.className = 'jx-para';
    container.insertBefore(wrapper, run[0]);
    for (const node of run) wrapper.appendChild(node);
    blocks.push({ element: wrapper, text, placeholders, links });
  }
  return blocks;
}

export function unwrapInlineRun(wrapper: HTMLElement): void {
  if (!wrapper.hasAttribute('data-juxta-para')) return;
  const parent = wrapper.parentNode;
  if (!parent) return;
  while (wrapper.firstChild) parent.insertBefore(wrapper.firstChild, wrapper);
  parent.removeChild(wrapper);
}

function matchesAnySelector(el: Element, selectors: string[] | undefined): boolean {
  if (!selectors || selectors.length === 0) return false;
  for (const sel of selectors) {
    try {
      if (el.matches(sel) || el.closest(sel)) return true;
    } catch {
      // ignore invalid selector
    }
  }
  return false;
}

const INLINE_LEAF_FORBIDDEN_CHILD_SELECTOR =
  'a, button, [role="button"], div, section, article, main, p, h1, h2, h3, h4, h5, h6, ul, ol, li, table, nav, header, footer, aside, form, input, select, textarea';

function isMeaningfulStandaloneInlineText(
  text: string,
  targetLang: TargetLanguage,
  minLength: number,
): boolean {
  const stripped = stripInlinePlaceholders(text).trim();
  if (stripped.length < minLength || !shouldTranslateText(text, targetLang)) return false;

  const hasNonLatinLetters = /[^\u0000-\u024F\s\p{P}\p{S}\d]/u.test(stripped);
  if (hasNonLatinLetters) {
    return (stripped.match(/[\p{L}]/gu)?.length ?? 0) >= 4;
  }
  // For Latin standalone links/spans, require either a multi-word phrase or a longer single word
  // so 1-word UI chrome ("Login", "Prev", "Next", "Edit", "Share") is not noisily translated.
  const hasMultipleWords = /[A-Za-z]{2,}\s+[A-Za-z0-9]{2,}/.test(stripped);
  return hasMultipleWords || stripped.length >= 14;
}

function isInShortLinkCluster(anchor: HTMLElement): boolean {
  const selfLen = (anchor.textContent ?? '').trim().length;
  if (selfLen >= 25) return false;
  const parent = anchor.parentElement;
  if (!parent) return false;
  let shortLinks = 0;
  for (const child of Array.from(parent.children)) {
    if (child.tagName.toUpperCase() === 'A' && (child.textContent ?? '').trim().length < 25) {
      shortLinks++;
      if (shortLinks >= 3) return true;
    }
  }
  return false;
}

const STRUCTURED_CELL_LEAF_TAGS = new Set(['SPAN', 'STRONG', 'B', 'EM', 'SMALL']);

function hasDirectNonWhitespaceText(el: HTMLElement): boolean {
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim().length > 0) {
      return true;
    }
  }
  return false;
}

/**
 * Detect structured CSS Grid / vertical Flex cards (such as `<li><span class="lv">...</span><b>C0</b><strong>No Memory</strong><span>No user context</span></li>`)
 * whose direct element children are independent layout cells rather than inline words of one sentence.
 * Descending into their individual cells preserves grid track geometry and card hierarchy instead of
 * concatenating labels + headings + descriptions into a single mashed translation block.
 */
function isStructuredGridOrColumnCard(el: HTMLElement): boolean {
  if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return false;
  }
  const style = window.getComputedStyle(el);
  const isGrid = style.display === 'grid' || style.display === 'inline-grid';
  const isFlexCol =
    (style.display === 'flex' || style.display === 'inline-flex') &&
    style.flexDirection.startsWith('column');
  if (!isGrid && !isFlexCol) return false;
  if (hasDirectNonWhitespaceText(el)) return false;

  let textBearingChildren = 0;
  for (const child of Array.from(el.children)) {
    if (!(child instanceof HTMLElement)) continue;
    if (shouldSkipElement(child) || !isVisibleElement(child)) continue;
    if ((child.textContent ?? '').trim().length >= 2) {
      textBearingChildren++;
      if (textBearingChildren >= 2) return true;
    }
  }
  return false;
}

function tryExtractStandaloneInlineLeaf(
  el: HTMLElement,
  targetLang: TargetLanguage,
  insideStructuredCard = false,
): ExtractedBlock | null {
  const tag = el.tagName.toUpperCase();
  if (tag !== 'A' && tag !== 'SPAN' && !(insideStructuredCard && STRUCTURED_CELL_LEAF_TAGS.has(tag))) {
    return null;
  }
  if (el.closest('button, [role="button"]')) return null;
  if (hasTranslatableBlockDescendant(el) || hasBlockLevelFallbackDescendant(el)) return null;

  if (tag === 'A') {
    if (el.closest('a') !== el) return null;
    const isFigureNode = isFigureAnchorNode(el);
    if (!isFigureNode && isInShortLinkCluster(el)) return null;
    const { text, placeholders, links } = extractTextWithPlaceholders(el);
    if (isFigureNode) {
      if (stripInlinePlaceholders(text).trim().length >= 4 && shouldTranslateText(text, targetLang)) {
        return { element: el, text, placeholders, links };
      }
      return null;
    }
    if (isMeaningfulStandaloneInlineText(text, targetLang, 8)) {
      return { element: el, text, placeholders, links };
    }
    return null;
  }

  // Standalone <span> or grid/flex-column cell label (<strong>/<b>/<span>): pure text leaf only
  if (el.closest('a') && !insideStructuredCard) return null;
  if (isDisplayContentsElement(el)) return null;
  if (el.querySelector(INLINE_LEAF_FORBIDDEN_CHILD_SELECTOR)) return null;
  const { text, placeholders, links } = extractTextWithPlaceholders(el);
  // Block/flex/grid-styled cell labels (common in modern Tailwind/Astro/React cards) act as title/subtitle rows.
  const minLen = insideStructuredCard || !isInlineDisplayElement(el) ? 6 : 10;
  if (isMeaningfulStandaloneInlineText(text, targetLang, minLen)) {
    return { element: el, text, placeholders, links };
  }
  // Inside structured KPI/grid cards, allow clean single-word alphabetic labels (e.g. "Cost", "Tokens", "Usage")
  // while skipping all-caps codes/currencies ("CNY", "C0"), clickable controls, and styled pill badges.
  if (insideStructuredCard) {
    const stripped = stripInlinePlaceholders(text).trim();
    if (
      stripped.length >= 4 &&
      stripped.length < 14 &&
      /^(?:[A-Z][a-z]{3,12}|[a-z]{4,13})$/.test(stripped) &&
      shouldTranslateText(text, targetLang)
    ) {
      const style =
        typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
          ? window.getComputedStyle(el)
          : null;
      if (!style || (style.cursor !== 'pointer' && !hasVisibleBackgroundOrBorder(style))) {
        return { element: el, text, placeholders, links };
      }
    }
  }
  return null;
}

function isReadableShortFallbackLabel(
  el: HTMLElement,
  stripped: string,
  insideStructuredCard: boolean,
): boolean {
  if (stripped.length >= 6) return true;
  // Allow clean 4-5 letter dashboard/KPI labels like "Cost", "Total", "Usage", "Price", "Date"
  // (or 3-5 letter words inside structured cards) while skipping ALL-CAPS codes ("CNY", "USD", "C0", "JSON")
  // and styled pill badges.
  const minLen = insideStructuredCard ? 3 : 4;
  if (stripped.length < minLen) return false;
  if (/^[A-Z0-9._-]+$/.test(stripped)) return false;
  if (!/^(?:[A-Z][a-z]{2,4}|[a-z]{3,5})$/.test(stripped)) return false;
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const style = window.getComputedStyle(el);
    if (INLINE_DISPLAY_VALUES.has(style.display)) return false;
    if (style.cursor === 'pointer') return false;
    if (hasVisibleBackgroundOrBorder(style)) return false;
  }
  return true;
}

function tryExtractLeafBlock(
  el: HTMLElement,
  targetLang: TargetLanguage,
  allowInlineFallback: boolean,
  insideStructuredCard = false,
): ExtractedBlock | null {
  if (isStructuredGridOrColumnCard(el)) return null;
  const tag = el.tagName.toUpperCase();
  if (PRIMARY_BLOCK_TAGS.has(tag) && !hasTranslatableBlockDescendant(el)) {
    const { text, placeholders, links } = extractTextWithPlaceholders(el);
    return shouldTranslateText(text, targetLang) ? { element: el, text, placeholders, links } : null;
  }
  if (
    FALLBACK_CONTAINER_TAGS.has(tag) &&
    !isDisplayContentsElement(el) &&
    (allowInlineFallback || !isInlineDisplayElement(el)) &&
    !hasTranslatableBlockDescendant(el) &&
    !hasBlockLevelFallbackDescendant(el)
  ) {
    const { text, placeholders, links } = extractTextWithPlaceholders(el);
    const stripped = stripInlinePlaceholders(text).trim();
    if (
      isReadableShortFallbackLabel(el, stripped, insideStructuredCard) &&
      shouldTranslateText(text, targetLang)
    ) {
      return { element: el, text, placeholders, links };
    }
  }
  return null;
}

export function extractTranslatableBlocks(
  root: HTMLElement,
  targetLang: TargetLanguage,
  alreadyTracked: WeakSet<HTMLElement> = new WeakSet(),
  overrideRule?: SiteRule | null,
): ExtractedBlock[] {
  const siteRule = overrideRule !== undefined ? overrideRule : matchSiteRule();
  const results: ExtractedBlock[] = [];
  const selected = new WeakSet<HTMLElement>();

  if (siteRule?.includeSelectors && siteRule.includeSelectors.length > 0) {
    const combined = siteRule.includeSelectors.join(', ');
    const candidates: Element[] = [];
    const enclosingMatch = root.closest(combined);
    if (enclosingMatch) candidates.push(enclosingMatch);
    candidates.push(...Array.from(root.querySelectorAll(combined)));

    const pageUsesIncludes =
      candidates.length > 0 || Boolean(root.ownerDocument.querySelector(combined));
    if (pageUsesIncludes) {
      for (const node of candidates) {
        if (!(node instanceof HTMLElement)) continue;
        if (alreadyTracked.has(node) || selected.has(node)) continue;
        if (shouldSkipElement(node) || !isVisibleElement(node)) continue;
        if (
          typeof node.getClientRects === 'function' &&
          node.getClientRects().length === 0 &&
          node.offsetParent === null &&
          typeof window !== 'undefined' &&
          window.innerWidth > 0 &&
          document.body?.getBoundingClientRect().height > 0
        ) {
          continue;
        }
        if (matchesAnySelector(node, siteRule.excludeSelectors)) continue;
        const upper = node.tagName.toUpperCase();
        if ((upper === 'TD' || upper === 'DIV' || upper === 'LI') && node.querySelector(combined)) {
          continue;
        }

        let parent = node.parentElement;
        let insideSelected = false;
        while (parent) {
          if (selected.has(parent) || alreadyTracked.has(parent)) {
            insideSelected = true;
            break;
          }
          parent = parent.parentElement;
        }
        if (insideSelected) continue;

        const { text, placeholders, links } = extractTextWithPlaceholders(node);
        if (shouldTranslateText(text, targetLang)) {
          selected.add(node);
          results.push({ element: node, text, placeholders, links });
        }
      }
      return results;
    }
  }

  const visit = (el: HTMLElement, insideStructuredCard = false) => {
    if (shouldSkipElement(el) || !isVisibleElement(el)) return;
    if (isCustomInteractiveControl(el)) return;
    if (matchesAnySelector(el, siteRule?.excludeSelectors)) return;
    if (alreadyTracked.has(el) || selected.has(el)) return;

    const structuredCard = isStructuredGridOrColumnCard(el);
    const tag = el.tagName.toUpperCase();
    if (!structuredCard && PRIMARY_BLOCK_TAGS.has(tag) && !hasTranslatableBlockDescendant(el)) {
      if (!isInIgnoredLandmark(el)) {
        const leaf = tryExtractLeafBlock(el, targetLang, true, insideStructuredCard);
        if (leaf) {
          selected.add(el);
          results.push(leaf);
        }
      }
      return;
    }

    if (!structuredCard && FALLBACK_CONTAINER_TAGS.has(tag) && !isInIgnoredLandmark(el)) {
      const leaf = tryExtractLeafBlock(el, targetLang, true, insideStructuredCard);
      if (leaf) {
        selected.add(el);
        results.push(leaf);
        return;
      }
    }

    if (
      (tag === 'A' ||
        tag === 'SPAN' ||
        (insideStructuredCard && STRUCTURED_CELL_LEAF_TAGS.has(tag))) &&
      !isInIgnoredLandmark(el)
    ) {
      const inlineLeaf = tryExtractStandaloneInlineLeaf(el, targetLang, insideStructuredCard);
      if (inlineLeaf) {
        selected.add(el);
        results.push(inlineLeaf);
        return;
      }
    }

    if (!isInIgnoredLandmark(el)) {
      for (const block of extractInlineRunBlocks(el, targetLang)) {
        selected.add(block.element);
        results.push(block);
      }
    }

    for (const child of Array.from(el.children)) {
      if (child instanceof HTMLElement) visit(child, structuredCard);
    }
  };

  if (siteRule?.rootSelectors && siteRule.rootSelectors.length > 0) {
    const combined = siteRule.rootSelectors.join(', ');
    const roots: HTMLElement[] = [];
    const enclosing = root.closest(combined);
    if (enclosing instanceof HTMLElement) roots.push(enclosing);
    else {
      for (const node of Array.from(root.querySelectorAll(combined))) {
        if (!(node instanceof HTMLElement)) continue;
        if (node.parentElement?.closest(combined)) continue;
        roots.push(node);
      }
    }
    if (roots.length > 0) {
      for (const contentRoot of roots) visit(enclosing ? root : contentRoot);
      return results;
    }
    if (root.ownerDocument.querySelector(combined)) return results;
  }

  visit(root);
  return results;
}

export function findTranslatableBlockAtPoint(
  target: EventTarget | null,
  targetLang: TargetLanguage,
  overrideRule?: SiteRule | null,
): ExtractedBlock | null {
  if (!target || !(target instanceof Node)) return null;

  let cur: HTMLElement | null =
    target instanceof HTMLElement ? target : target.parentElement;
  if (!cur) return null;

  if (cur.closest('[data-juxta-ui]')) return null;

  const transNode = cur.closest('[data-juxta-trans]');
  if (transNode) {
    const host = transNode.closest('[data-jx-host="1"]');
    if (host instanceof HTMLElement) {
      const { text, placeholders, links } = extractTextWithPlaceholders(host);
      if (text) return { element: host, text, placeholders, links };
    }
    return null;
  }

  if (cur.closest('pre, input, textarea, select, button, svg, canvas, [contenteditable="true"]')) {
    return null;
  }

  const siteRule = overrideRule !== undefined ? overrideRule : matchSiteRule();

  if (siteRule?.includeSelectors && siteRule.includeSelectors.length > 0) {
    const matched = cur.closest(siteRule.includeSelectors.join(', '));
    if (
      matched instanceof HTMLElement &&
      !shouldSkipElement(matched) &&
      isVisibleElement(matched) &&
      !matchesAnySelector(matched, siteRule.excludeSelectors)
    ) {
      const { text, placeholders, links } = extractTextWithPlaceholders(matched);
      if (shouldTranslateText(text, targetLang)) {
        return { element: matched, text, placeholders, links };
      }
    }
    return null;
  }

  let inlineFallback: ExtractedBlock | null = null;

  while (cur && cur !== document.body && cur !== document.documentElement) {
    if (matchesAnySelector(cur, siteRule?.excludeSelectors)) return null;

    if (cur.getAttribute('data-jx-host') === '1') {
      const { text, placeholders, links } = extractTextWithPlaceholders(cur);
      if (text) return { element: cur, text, placeholders, links };
    }

    if (!shouldSkipElement(cur) && isVisibleElement(cur)) {
      const leaf = tryExtractLeafBlock(cur, targetLang, false);
      if (leaf) return leaf;
      if (!inlineFallback && !isInIgnoredLandmark(cur)) {
        inlineFallback = tryExtractStandaloneInlineLeaf(cur, targetLang);
      }
    }

    cur = cur.parentElement;
  }

  return inlineFallback;
}
