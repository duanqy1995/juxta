import { createDefaultReadingHooksSettings } from '@/lib/hooks/presets';
import { t } from '@/lib/i18n';
import type {
  FloatingButtonMode,
  FreeEngineId,
  HoverTriggerKey,
  ProviderProfile,
  SelectionTriggerMode,
  TargetLanguage,
  TranslationMode,
  TranslationTheme,
  UserSettings,
} from '@/types';

export const TARGET_LANGUAGES: ReadonlyArray<{
  value: TargetLanguage;
  label: string;
  promptName: string;
}> = [
  { value: 'zh-CN', label: '简体中文', promptName: 'Simplified Chinese' },
  { value: 'zh-TW', label: '繁體中文', promptName: 'Traditional Chinese' },
  { value: 'en', label: 'English', promptName: 'English' },
  { value: 'ja', label: '日本語', promptName: 'Japanese' },
  { value: 'ko', label: '한국어', promptName: 'Korean' },
  { value: 'es', label: 'Español', promptName: 'Spanish' },
  { value: 'fr', label: 'Français', promptName: 'French' },
  { value: 'de', label: 'Deutsch', promptName: 'German' },
  { value: 'pt-BR', label: 'Português (Brasil)', promptName: 'Brazilian Portuguese' },
  { value: 'ru', label: 'Русский', promptName: 'Russian' },
  { value: 'it', label: 'Italiano', promptName: 'Italian' },
  { value: 'ar', label: 'العربية', promptName: 'Arabic' },
];

/**
 * Resolve a sensible initial target language from Chrome's UI locale so non-Chinese users
 * (e.g. pt-BR, es, fr, de, zh-TW, ja, ko) immediately get their native language on first install.
 * Falls back to `'zh-CN'` when running outside an extension UI runtime (e.g. unit tests).
 */
export function resolveDefaultTargetLanguage(rawLocale?: string): TargetLanguage {
  const source =
    rawLocale ??
    (typeof chrome !== 'undefined' && typeof chrome.i18n?.getUILanguage === 'function'
      ? chrome.i18n.getUILanguage()
      : undefined);
  if (!source) return 'zh-CN';
  const norm = source.trim().toLowerCase().replace(/_/g, '-');
  if (!norm) return 'zh-CN';

  if (norm.startsWith('zh')) {
    if (norm.includes('hant') || norm.endsWith('-tw') || norm.endsWith('-hk') || norm.endsWith('-mo')) {
      return 'zh-TW';
    }
    return 'zh-CN';
  }
  if (norm === 'ja' || norm.startsWith('ja-')) return 'ja';
  if (norm === 'ko' || norm.startsWith('ko-')) return 'ko';
  if (norm === 'es' || norm.startsWith('es-')) return 'es';
  if (norm === 'fr' || norm.startsWith('fr-')) return 'fr';
  if (norm === 'de' || norm.startsWith('de-')) return 'de';
  if (norm === 'pt' || norm.startsWith('pt-')) return 'pt-BR';
  if (norm === 'ru' || norm.startsWith('ru-')) return 'ru';
  if (norm === 'it' || norm.startsWith('it-')) return 'it';
  if (norm === 'ar' || norm.startsWith('ar-')) return 'ar';
  return 'en';
}

export const TRANSLATION_THEMES: ReadonlyArray<{
  value: TranslationTheme;
  readonly label: string;
  readonly description: string;
}> = [
  {
    value: 'clean',
    get label() {
      return t('choice.theme.clean');
    },
    get description() {
      return t('choice.theme.clean.desc');
    },
  },
  {
    value: 'weakening',
    get label() {
      return t('choice.theme.weakening');
    },
    get description() {
      return t('choice.theme.weakening.desc');
    },
  },
  {
    value: 'border',
    get label() {
      return t('choice.theme.border');
    },
    get description() {
      return t('choice.theme.border.desc');
    },
  },
  {
    value: 'subtle',
    get label() {
      return t('choice.theme.subtle');
    },
    get description() {
      return t('choice.theme.subtle.desc');
    },
  },
];

export const FLOATING_BUTTON_MODES: ReadonlyArray<{
  value: FloatingButtonMode;
  readonly label: string;
  readonly description: string;
}> = [
  {
    value: 'auto',
    get label() {
      return t('choice.floating.auto');
    },
    get description() {
      return t('choice.floating.auto.desc');
    },
  },
  {
    value: 'always',
    get label() {
      return t('choice.floating.always');
    },
    get description() {
      return t('choice.floating.always.desc');
    },
  },
  {
    value: 'never',
    get label() {
      return t('choice.floating.never');
    },
    get description() {
      return t('choice.floating.never.desc');
    },
  },
];

export const SELECTION_TRIGGER_MODES: ReadonlyArray<{
  value: SelectionTriggerMode;
  readonly label: string;
  readonly description: string;
}> = [
  {
    value: 'icon',
    get label() {
      return t('choice.selection.icon');
    },
    get description() {
      return t('choice.selection.icon.desc');
    },
  },
  {
    value: 'direct',
    get label() {
      return t('choice.selection.direct');
    },
    get description() {
      return t('choice.selection.direct.desc');
    },
  },
];

export const FREE_ENGINES: ReadonlyArray<{
  value: FreeEngineId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
}> = [
  {
    value: 'microsoft',
    get label() {
      return t('service.microsoft');
    },
    get shortLabel() {
      return t('service.microsoft.short');
    },
    get description() {
      return t('choice.engine.microsoft.desc');
    },
  },
  {
    value: 'google',
    get label() {
      return t('service.google');
    },
    get shortLabel() {
      return t('service.google.short');
    },
    get description() {
      return t('choice.engine.google.desc');
    },
  },
  {
    value: 'chrome',
    get label() {
      return t('service.chrome');
    },
    get shortLabel() {
      return t('service.chrome.short');
    },
    get description() {
      return t('choice.engine.chrome.desc');
    },
  },
];

export const TRANSLATION_MODES: ReadonlyArray<{
  value: TranslationMode;
  readonly label: string;
  readonly description: string;
}> = [
  {
    value: 'auto',
    get label() {
      return t('choice.mode.auto');
    },
    get description() {
      return t('choice.mode.auto.desc');
    },
  },
  {
    value: 'free',
    get label() {
      return t('choice.mode.free');
    },
    get description() {
      return t('choice.mode.free.desc');
    },
  },
];

export function getFreeEngineShortLabel(engine: FreeEngineId): string {
  return FREE_ENGINES.find((item) => item.value === engine)?.shortLabel ?? t('service.microsoft.short');
}

export function getLanguagePromptName(lang: TargetLanguage): string {
  return TARGET_LANGUAGES.find((item) => item.value === lang)?.promptName ?? 'Simplified Chinese';
}

export function getLanguageDisplayLabel(lang: TargetLanguage): string {
  return TARGET_LANGUAGES.find((item) => item.value === lang)?.label ?? lang;
}

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
}

export function getHoverTriggerKeyLabel(key: HoverTriggerKey): string {
  const mac = isMacPlatform();
  if (key === 'Alt') return mac ? 'Option (⌥)' : 'Alt';
  if (key === 'Shift') return 'Shift (⇧)';
  if (key === 'Control') return mac ? 'Control (⌃)' : 'Ctrl';
  return t('choice.hoverKey.off');
}

export function getToggleShortcutLabel(): string {
  return isMacPlatform() ? 'Option + S' : 'Alt + S';
}

export async function readBoundToggleShortcut(): Promise<string> {
  try {
    const cmds = await chrome.commands?.getAll?.();
    const cmd = cmds?.find((c) => c.name === 'toggle-translate');
    if (cmd) return cmd.shortcut || getToggleShortcutLabel();
  } catch {
    // ignore outside extension runtime
  }
  return getToggleShortcutLabel();
}

export function createDefaultProfiles(): ProviderProfile[] {
  return [];
}

export function createDefaultSettings(): UserSettings {
  const profiles = createDefaultProfiles();
  const targetLang = resolveDefaultTargetLanguage();
  return {
    activeProfileId: profiles[0]?.id ?? '',
    profiles,
    targetLang,
    displayMode: 'bilingual',
    theme: 'clean',
    floatingButtonMode: 'auto',
    hiddenFloatingDomains: [],
    enableSelectionTranslate: true,
    selectionTriggerMode: 'icon',
    enableHoverTranslate: true,
    hoverTriggerKey: 'Alt',
    enableImageExplain: true,
    visionProfileId: '',
    translationMode: 'auto',
    freeEngine: 'microsoft',
    subtitle: {
      enabled: true,
      bilingual: true,
      fontSize: 20,
      bgOpacity: 0.72,
      useLlmSegmentation: true,
      positionX: 50,
      positionY: 10,
    },
    asr: {
      provider: 'follow',
      baseUrl: 'https://api.siliconflow.cn/v1',
      apiKey: '',
      model: 'FunAudioLLM/SenseVoiceSmall',
      protocol: 'auto',
      authMode: 'bearer',
      sourceLang: 'auto',
    },
    sitePolicies: {},
    glossary: [],
    readingHooks: createDefaultReadingHooksSettings(),
  };
}
