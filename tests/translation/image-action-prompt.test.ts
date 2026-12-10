import { describe, expect, it } from 'vitest';
import {
  buildImageActionMessages,
  buildVectorFallbackImageMessages,
} from '@/lib/translation/image-action-prompt';

describe('image-action-prompt', () => {
  it('builds structured multimodal summary and label-translation prompts with caption and glossary', () => {
    const summaryMsgs = buildImageActionMessages({
      mode: 'summary',
      targetLang: 'zh-CN',
      pageTitle: 'Evaluating Semantic Learning vs Interface Shortcutting',
      caption: 'Figure 1: Standard ENV vs Perturbed ENV benchmark comparison.',
      glossary: [{ id: 'g1', source: 'Perturbed ENV', target: '扰动环境', enabled: true }],
      image: { mimeType: 'image/jpeg', data: 'QUJDRA==' },
    });

    expect(summaryMsgs).toHaveLength(2);
    expect(summaryMsgs[0].role).toBe('system');
    expect(String(summaryMsgs[0].content)).toContain('【一句话结论】');
    expect(String(summaryMsgs[0].content)).toContain('【结构与流程拆解】');
    expect(String(summaryMsgs[0].content)).toContain('Perturbed ENV');

    expect(Array.isArray(summaryMsgs[1].content)).toBe(true);
    const parts = summaryMsgs[1].content as Array<{ type: string; text?: string; data?: string }>;
    expect(parts[0].text).toContain('Figure 1:');
    expect(parts[1]).toMatchObject({ type: 'image', mimeType: 'image/jpeg', data: 'QUJDRA==' });

    const translateMsgs = buildImageActionMessages({
      mode: 'translate',
      targetLang: 'en',
      caption: 'Figure 2: Pipeline overview',
      image: { mimeType: 'image/png', data: 'WFlZ' },
    });
    expect(String(translateMsgs[0].content)).toContain('Extract and translate ALL visible text');
    expect(String(translateMsgs[0].content)).toContain('English');
  });

  it('builds vector-text fallback messages when no vision model is configured', () => {
    const msgs = buildVectorFallbackImageMessages({
      mode: 'summary',
      targetLang: 'zh-CN',
      pageTitle: 'Sample Research Paper',
      caption: 'Figure 1: Agent robustness test.',
      fallbackText: 'Standard ENV ε\nPerturbed ENV ε′\nSmall Δ: Semantic Learning\nBig Δ: Interface Shortcutting',
    });

    expect(msgs).toHaveLength(2);
    expect(typeof msgs[1].content).toBe('string');
    expect(String(msgs[1].content)).toContain('Standard ENV');
    expect(String(msgs[1].content)).toContain('Interface Shortcutting');
    expect(String(msgs[0].content)).toContain('embedded text labels');
  });
});
