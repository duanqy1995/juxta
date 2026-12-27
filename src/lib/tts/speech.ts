/**
 * Zero-dependency lightweight browser Text-to-Speech (`window.speechSynthesis`) helper.
 * Supports one-click read-aloud / stop toggle in selection & figure popovers with auto language detection.
 */
import type { TargetLanguage } from '@/types';

const LANG_TO_BCP47: Record<TargetLanguage, string> = {
  'zh-CN': 'zh-CN',
  'zh-TW': 'zh-TW',
  en: 'en-US',
  ja: 'ja-JP',
  ko: 'ko-KR',
  es: 'es-ES',
  fr: 'fr-FR',
  de: 'de-DE',
  'pt-BR': 'pt-BR',
  ru: 'ru-RU',
  it: 'it-IT',
  ar: 'ar-SA',
};

export function inferSpeechLang(text: string, fallbackTargetLang: TargetLanguage): string {
  const sample = text.slice(0, 400);
  if (/[\u3040-\u30ff]/.test(sample)) return 'ja-JP';
  if (/[\uac00-\ud7af]/.test(sample)) return 'ko-KR';
  if (/[\u0600-\u06ff]/.test(sample)) return 'ar-SA';
  if (/[\u0400-\u04ff]/.test(sample)) return 'ru-RU';
  const cjk = (sample.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const latin = (sample.match(/[A-Za-z]/g) ?? []).length;
  if (cjk >= 2 && cjk * 2 >= latin) {
    return fallbackTargetLang === 'zh-TW' ? 'zh-TW' : 'zh-CN';
  }
  if (latin >= 3 && cjk === 0) {
    if (
      fallbackTargetLang !== 'zh-CN' &&
      fallbackTargetLang !== 'zh-TW' &&
      fallbackTargetLang !== 'ja' &&
      fallbackTargetLang !== 'ko' &&
      fallbackTargetLang !== 'ar' &&
      fallbackTargetLang !== 'ru'
    ) {
      return LANG_TO_BCP47[fallbackTargetLang];
    }
    return 'en-US';
  }
  return LANG_TO_BCP47[fallbackTargetLang] ?? 'en-US';
}

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.speechSynthesis !== 'undefined' &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

let activeStopCallback: (() => void) | null = null;

export function stopSpeaking(): void {
  const prev = activeStopCallback;
  activeStopCallback = null;
  try {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // ignore
  }
  prev?.();
}

export function toggleSpeakText(
  rawText: string,
  fallbackTargetLang: TargetLanguage,
  onStateChange?: (speaking: boolean) => void,
): boolean {
  if (!isSpeechSynthesisSupported()) return false;
  const cleaned = rawText.replace(/\s+/g, ' ').trim();
  if (!cleaned) return false;

  if (activeStopCallback) {
    stopSpeaking();
    return false;
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(cleaned.slice(0, 4000));
    const lang = inferSpeechLang(cleaned, fallbackTargetLang);
    utterance.lang = lang;

    const voices = window.speechSynthesis.getVoices?.() ?? [];
    const prefix = lang.split('-')[0].toLowerCase();
    const exactVoice =
      voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
    if (exactVoice) utterance.voice = exactVoice;

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (activeStopCallback === finish) activeStopCallback = null;
      onStateChange?.(false);
    };

    activeStopCallback = finish;
    utterance.onend = finish;
    utterance.onerror = finish;
    onStateChange?.(true);
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    activeStopCallback = null;
    onStateChange?.(false);
    return false;
  }
}
