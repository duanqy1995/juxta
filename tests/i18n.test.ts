import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getUiLocale, messages, setUiLocale, t } from '@/lib/i18n';

const STORE_LOCALES = ['en', 'zh_CN', 'zh_TW', 'ja', 'ko', 'es', 'pt_BR'] as const;

describe('i18n catalogs', () => {
  it('maintains 100% message key parity between en and zh-CN', () => {
    const enKeys = Object.keys(messages.en).sort();
    const zhKeys = Object.keys(messages['zh-CN']).sort();
    expect(enKeys).toEqual(zhKeys);
    for (const key of enKeys) {
      expect(messages.en[key as keyof typeof messages.en].length).toBeGreaterThan(0);
      expect(messages['zh-CN'][key as keyof typeof messages.en].length).toBeGreaterThan(0);
    }
  });

  it('switches locales cleanly and interpolates placeholders', () => {
    setUiLocale('en');
    expect(getUiLocale()).toBe('en');
    expect(t('pill.translating', { pct: 42 })).toBe('Translating 42%');

    setUiLocale('zh-CN');
    expect(getUiLocale()).toBe('zh-CN');
    expect(t('pill.translating', { pct: 42 })).toBe('翻译中 42%');
  });

  it('keeps all Chrome Web Store _locales manifests valid and within store length limits', () => {
    const root = path.resolve(process.cwd(), 'public/_locales');
    for (const locale of STORE_LOCALES) {
      const raw = fs.readFileSync(path.join(root, locale, 'messages.json'), 'utf8');
      const parsed = JSON.parse(raw) as Record<string, { message: string }>;
      expect(parsed.extName?.message.length).toBeGreaterThan(0);
      expect(parsed.extName?.message.length).toBeLessThanOrEqual(75);
      expect(parsed.extDescription?.message.length).toBeGreaterThan(0);
      expect(parsed.extDescription?.message.length).toBeLessThanOrEqual(132);
      expect(parsed.cmdToggleTranslate?.message.length).toBeGreaterThan(0);
    }
  });
});
