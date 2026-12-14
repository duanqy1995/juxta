import type { TargetLanguage } from '@/types';

const SAMPLE_SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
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
  'NAV',
  'FOOTER',
  'IFRAME',
]);

const MAX_SAMPLE_CHARS = 2400;

const NON_ENGLISH_LATIN_DIACRITICS = /[àâäæçéèêëîïôöœùûüÿñßáíóúãõåøłńśźżčďěňřšťůž]/gi;
const LATIN_TARGET_SIGNATURES: Partial<
  Record<TargetLanguage, { words: RegExp; diacritics?: RegExp }>
> = {
  es: {
    words:
      /\b(el|la|los|las|una|unos|unas|para|con|por|que|del|como|pero|más|este|esta|estos|estas|también|puede|sobre|entre|todo|todos|cuando|desde|hasta|según|donde)\b/gi,
    diacritics: /[ñáéíóúü¿¡]/gi,
  },
  fr: {
    words:
      /\b(le|la|les|des|une|dans|pour|avec|est|sont|mais|sur|pas|nous|vous|cette|cette|aux|qui|que|tout|tous|plus|comme|aussi|être|avoir|entre|sans|sous)\b/gi,
    diacritics: /[éèêëàâæçîïôöœùûüÿ]/gi,
  },
  de: {
    words:
      /\b(der|die|das|und|ist|nicht|mit|für|auf|ein|eine|einer|eines|ich|sie|wir|auch|noch|oder|aber|nach|über|unter|kann|werden|wird|sind|haben|durch|bei|von|vom|zum|zur)\b/gi,
    diacritics: /[äöüß]/gi,
  },
  'pt-BR': {
    words:
      /\b(não|uma|uns|umas|dos|das|com|para|por|que|como|mais|mas|isso|este|esta|estes|estas|também|pode|podem|sobre|entre|todos|todas|quando|muito|você|são|está|estão|pelo|pela)\b/gi,
    diacritics: /[ãõçáéíóúâêôà]/gi,
  },
  it: {
    words:
      /\b(il|lo|la|gli|le|del|della|degli|delle|per|che|anche|non|con|una|sono|come|più|questo|questa|questi|queste|tutto|tutti|dalla|dalle|nel|nella|sul|sulla|tra|fra)\b/gi,
    diacritics: /[àèéìòóù]/gi,
  },
};

function looksLikeSpecificLatinLanguage(text: string, targetLang: TargetLanguage): boolean {
  const sig = LATIN_TARGET_SIGNATURES[targetLang];
  if (!sig) return false;
  const totalWords = text.match(/[A-Za-z\u00C0-\u024F]{2,}/g)?.length ?? 0;
  if (totalWords < 3) return false;
  const matchedWords = text.match(sig.words)?.length ?? 0;
  const matchedDiacritics = sig.diacritics ? (text.match(sig.diacritics)?.length ?? 0) : 0;
  if (matchedWords >= 3 && matchedWords / totalWords >= 0.2) return true;
  if (matchedWords >= 2 && matchedDiacritics >= 1 && matchedWords / totalWords >= 0.14) return true;
  if (matchedDiacritics >= 3 && matchedWords >= 1) return true;
  return false;
}

const NON_ENGLISH_LATIN_WORDS =
  /\b(der|die|das|und|ist|nicht|mit|für|auf|ein|eine|ich|sie|wir|les|des|une|dans|pour|avec|est|sont|mais|sur|pas|nous|vous|los|las|una|para|con|por|que|del|como|pero|más|sono|della|degli|per|che|anche|non|não|uma|dos|das|com|isso|het|een|van|voor|met)\b/gi;

export function stripInlinePlaceholders(text: string): string {
  return text.replace(/\{\{C\d+\}\}/g, '').replace(/\{\{\/?L\d+\}\}/g, '');
}

export function looksLikeNonEnglishLatin(text: string): boolean {
  const diacritics = text.match(NON_ENGLISH_LATIN_DIACRITICS)?.length ?? 0;
  if (diacritics >= 2) return true;
  const foreignWords = text.match(NON_ENGLISH_LATIN_WORDS)?.length ?? 0;
  const totalWords = text.match(/[A-Za-z\u00C0-\u024F]{2,}/g)?.length ?? 0;
  if (foreignWords >= 2 && foreignWords / Math.max(1, totalWords) >= 0.14) return true;
  if (diacritics >= 1 && foreignWords >= 1) return true;
  return false;
}

export function isTriviallyIdenticalTranslation(
  sourceText: string,
  translatedText: string,
): boolean {
  const normalize = (s: string) =>
    stripInlinePlaceholders(s)
      .replace(/[\s\p{P}\p{S}]+/gu, '')
      .toLowerCase();

  const a = normalize(sourceText);
  const b = normalize(translatedText);
  if (!a) return true;
  if (!b) return false;
  return a === b;
}

export function shouldTranslateText(text: string, targetLang: TargetLanguage): boolean {
  const stripped = stripInlinePlaceholders(text).trim();
  if (stripped.length < 2) return false;

  if (
    /^(https?:\/\/\S+|mailto:\S+|[\w.+-]+@[\w-]+\.[\w.-]+|[@#][\w.-]+|[a-z0-9-]+(\.[a-z0-9-]+){1,3}(\/\S*)?|[a-z0-9_.-]+\/[a-z0-9_.-]+(?::[\w.-]+)?|[a-z0-9_-]*\*{3,}[a-z0-9_-]*|[0-9a-f]{4,}(?:\.{2,3}|…|-)[0-9a-f-]{4,}|[0-9a-f]{8,})$/i.test(
      stripped,
    )
  ) {
    return false;
  }

  if (
    /^([$€£¥]\s*[\d.,]+\s*(?:(?:USD|CNY|RMB|EUR|GBP|JPY|KRW|HKD|TWD|AUD|CAD|CHF|SGD)\b|\/\s*[\d.,]*\s*[a-z]+)?|[\d.,]+\s*(k|m|b|t)?\s*(gb|mb|ms|s|%|tok\/s|tokens?|context)|[\d.,]+\s*(k|m|b|t)|\d+\s*(s|m|h|d|w|mo|y|sec|min|mins|hr|hrs|hour|hours|day|days|week|weeks|month|months|year|years)\s*(ago)?)$/i.test(
      stripped,
    )
  ) {
    return false;
  }

  const meaningfulChars = stripped.match(/[\p{L}]/gu);
  if (!meaningfulChars || meaningfulChars.length < 2) return false;

  const cjkChars = stripped.match(/[\u4e00-\u9fff]/g)?.length ?? 0;
  const kanaChars = stripped.match(/[\u3040-\u30ff]/g)?.length ?? 0;
  const hangulChars = stripped.match(/[\uac00-\ud7af]/g)?.length ?? 0;
  const cyrillicChars = stripped.match(/[\u0400-\u04ff]/g)?.length ?? 0;
  const arabicChars = stripped.match(/[\u0600-\u06ff]/g)?.length ?? 0;
  const latinChars = stripped.match(/[A-Za-z]/g)?.length ?? 0;
  const englishWords = stripped.match(/[A-Za-z]{2,}/g)?.length ?? 0;
  const totalLetters = meaningfulChars.length;

  if (targetLang === 'zh-CN' || targetLang === 'zh-TW') {
    if (kanaChars >= 2 || (kanaChars >= 1 && cjkChars >= 1)) return true;
    const hasLongEnglishSentence = /([A-Za-z]{2,}\s+){6,}[A-Za-z]{2,}/.test(stripped);
    if (cjkChars >= 4 && !hasLongEnglishSentence && cjkChars >= englishWords * 1.1) {
      return false;
    }
    if (cjkChars / totalLetters >= 0.5 && !hasLongEnglishSentence) {
      return false;
    }
  } else if (targetLang === 'en') {
    if (
      latinChars / totalLetters >= 0.85 &&
      cjkChars + kanaChars + hangulChars + cyrillicChars + arabicChars === 0 &&
      !looksLikeNonEnglishLatin(stripped)
    ) {
      return false;
    }
  } else if (targetLang === 'ja') {
    if ((kanaChars + cjkChars) / totalLetters >= 0.65 && kanaChars >= 2) {
      return false;
    }
  } else if (targetLang === 'ko') {
    if (hangulChars / totalLetters >= 0.6) {
      return false;
    }
  } else if (targetLang === 'ru') {
    if (cyrillicChars / totalLetters >= 0.6) {
      return false;
    }
  } else if (targetLang === 'ar') {
    if (arabicChars / totalLetters >= 0.6) {
      return false;
    }
  } else if (
    latinChars / totalLetters >= 0.7 &&
    cjkChars + kanaChars + hangulChars + cyrillicChars + arabicChars === 0 &&
    looksLikeSpecificLatinLanguage(stripped, targetLang)
  ) {
    return false;
  }

  return true;
}

function matchesHtmlLang(rawLang: string, targetLang: TargetLanguage): boolean | null {
  const normalized = rawLang.trim().toLowerCase().replace(/_/g, '-');
  if (!normalized) return null;

  if (targetLang === 'zh-CN') {
    if (normalized.includes('hant') || normalized.endsWith('-tw') || normalized.endsWith('-hk') || normalized.endsWith('-mo')) {
      return false;
    }
    if (normalized === 'zh' || normalized.startsWith('zh-')) return true;
    if (/^(en|ja|ko|fr|de|es|ru|pt|it|ar)\b/.test(normalized)) return false;
  } else if (targetLang === 'zh-TW') {
    if (normalized.includes('hant') || normalized.endsWith('-tw') || normalized.endsWith('-hk') || normalized.endsWith('-mo')) {
      return true;
    }
    if (/^(zh|en|ja|ko|fr|de|es|ru|pt|it|ar)\b/.test(normalized)) return false;
  } else if (targetLang === 'ja') {
    if (normalized === 'ja' || normalized.startsWith('ja-') || normalized === 'jp') return true;
    if (/^(zh|en|ko|es|fr|de|pt|ru|it|ar)\b/.test(normalized)) return false;
  } else if (targetLang === 'ko') {
    if (normalized === 'ko' || normalized.startsWith('ko-') || normalized === 'kr') return true;
    if (/^(zh|en|ja|es|fr|de|pt|ru|it|ar)\b/.test(normalized)) return false;
  } else {
    const prefix = targetLang.split('-')[0].toLowerCase();
    if (normalized === prefix || normalized.startsWith(`${prefix}-`)) return true;
    if (/^(zh|en|ja|ko|es|fr|de|pt|ru|it|ar)\b/.test(normalized)) return false;
  }

  return null;
}

export function isSampleInTargetLanguage(
  sample: string,
  targetLang: TargetLanguage,
): boolean | null {
  const cleaned = sample.replace(/https?:\/\/\S+/gi, ' ').trim();
  const letters = cleaned.match(/[\p{L}]/gu);
  if (!letters || letters.length < 18) return null;

  const cjk = cleaned.match(/[\u4e00-\u9fff]/g)?.length ?? 0;
  const kana = cleaned.match(/[\u3040-\u30ff]/g)?.length ?? 0;
  const hangul = cleaned.match(/[\uac00-\ud7af]/g)?.length ?? 0;
  const cyrillic = cleaned.match(/[\u0400-\u04ff]/g)?.length ?? 0;
  const arabic = cleaned.match(/[\u0600-\u06ff]/g)?.length ?? 0;
  const latin = cleaned.match(/[A-Za-z]/g)?.length ?? 0;
  const total = letters.length;

  if (targetLang === 'zh-CN' || targetLang === 'zh-TW') {
    if (kana >= 10 && kana / Math.max(1, cjk + kana) >= 0.12) return false;
    const weightedCjk = cjk * 3.5;
    const weightedTotal =
      weightedCjk +
      latin +
      kana * 2 +
      hangul * 2 +
      Math.max(0, total - cjk - kana - hangul - latin);
    return cjk >= 16 && weightedCjk / Math.max(1, weightedTotal) >= 0.42;
  }

  if (targetLang === 'en') {
    if (looksLikeNonEnglishLatin(cleaned)) return false;
    return latin >= 30 && latin / total >= 0.85 && cjk + kana + hangul + cyrillic + arabic < 12;
  }

  if (targetLang === 'ja') {
    return kana >= 12 && (kana + cjk) / total >= 0.35;
  }

  if (targetLang === 'ko') {
    return hangul >= 15 && hangul / total >= 0.35;
  }

  if (targetLang === 'ru') {
    return cyrillic >= 18 && cyrillic / total >= 0.45;
  }

  if (targetLang === 'ar') {
    return arabic >= 18 && arabic / total >= 0.45;
  }

  return (
    latin >= 24 &&
    latin / total >= 0.7 &&
    cjk + kana + hangul + cyrillic + arabic < 12 &&
    looksLikeSpecificLatinLanguage(cleaned, targetLang)
  );
}

function collectVisibleSampleText(root: Element): string {
  const parts: string[] = [];
  let charCount = 0;

  const walk = (node: Node) => {
    if (charCount >= MAX_SAMPLE_CHARS) return;

    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (text.length >= 2) {
        parts.push(text);
        charCount += text.length + 1;
      }
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;

    if (SAMPLE_SKIP_TAGS.has(el.tagName.toUpperCase())) return;
    if (
      el.hasAttribute('data-juxta-ui') ||
      el.hasAttribute('data-juxta-trans') ||
      el.getAttribute('aria-hidden') === 'true'
    ) {
      return;
    }
    if (el instanceof HTMLElement && el.hidden) return;

    for (const child of Array.from(el.childNodes)) {
      walk(child);
      if (charCount >= MAX_SAMPLE_CHARS) break;
    }
  };

  walk(root);
  return parts.join(' ').slice(0, MAX_SAMPLE_CHARS);
}

export function detectPageIsTargetLanguage(doc: Document, targetLang: TargetLanguage): boolean {
  const mainContainer =
    doc.querySelector('main, article, [role="main"]') ?? doc.body ?? doc.documentElement;

  let sample = mainContainer ? collectVisibleSampleText(mainContainer) : '';
  if (sample.length < 80 && doc.body && mainContainer !== doc.body) {
    sample = collectVisibleSampleText(doc.body);
  }

  const byContent = isSampleInTargetLanguage(sample, targetLang);
  if (byContent !== null) return byContent;

  const titleCheck = isSampleInTargetLanguage(doc.title || '', targetLang);
  if (titleCheck !== null) return titleCheck;

  const htmlLangMatch = matchesHtmlLang(doc.documentElement?.lang || '', targetLang);
  if (htmlLangMatch !== null) return htmlLangMatch;

  return false;
}
