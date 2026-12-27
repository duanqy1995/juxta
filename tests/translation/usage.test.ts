import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GLOBAL_USAGE_STORAGE_KEY,
  createEmptyUsage,
  createGlobalUsageStore,
  estimateCostUsd,
  estimateTextTokens,
  formatUsageSummary,
  mergeUsage,
} from '@/lib/translation/usage';
import type { ProviderProfile } from '@/types';

describe('usage-tracker & incremental local analytics', () => {
  const deepseek: ProviderProfile = {
    id: 'ds',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: 'sk-test',
    model: 'deepseek-chat',
  };

  const ollama: ProviderProfile = {
    id: 'ol',
    name: 'Ollama',
    baseUrl: 'http://localhost:11434/v1',
    apiKey: '',
    model: 'qwen2.5:7b',
  };

  const freeMs: ProviderProfile = {
    id: 'ms',
    name: '微软免费翻译',
    baseUrl: 'free://microsoft-free',
    apiKey: '',
    model: 'microsoft-free',
  };

  const memStore: Record<string, unknown> = {};

  beforeEach(() => {
    for (const k of Object.keys(memStore)) delete memStore[k];
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          async get(key: string) {
            return key in memStore ? { [key]: memStore[key] } : {};
          },
          async set(items: Record<string, unknown>) {
            Object.assign(memStore, items);
          },
          async clear() {
            for (const k of Object.keys(memStore)) delete memStore[k];
          },
        },
      },
    });
  });

  it('estimates tokens and discounts cached prompt tokens accurately across cloud, local, and free engines', () => {
    expect(estimateTextTokens('Hello world from Juxta')).toBeGreaterThan(0);
    const uncachedCost = estimateCostUsd(deepseek, 10_000, 2_000, 0);
    const cachedCost = estimateCostUsd(deepseek, 10_000, 2_000, 8_000);
    expect(uncachedCost).toBeGreaterThan(0);
    expect(cachedCost).toBeLessThan(uncachedCost);
    expect(estimateCostUsd(ollama, 1000, 500, 500)).toBe(0);
    expect(estimateCostUsd(freeMs, 1000, 500)).toBe(0);

    const acc = mergeUsage(createEmptyUsage('DeepSeek', false), {
      promptTokens: 1200,
      cachedPromptTokens: 800,
      completionTokens: 600,
      totalTokens: 1800,
      estimatedCostUsd: estimateCostUsd(deepseek, 1200, 600, 800),
      requests: 1,
    });
    expect(acc.cachedPromptTokens).toBe(800);
    expect(formatUsageSummary(acc)).toBe('1.8k tok');
    expect(formatUsageSummary(createEmptyUsage('微软免费翻译', true))).toBe('微软免费翻译');
  });

  it('deduplicates repeated eventIds, bounds daily buckets to 30 days, and migrates legacy records', async () => {
    // Seed a legacy v0.1 record without daily/byModel/byScene
    await chrome.storage.local.set({
      [GLOBAL_USAGE_STORAGE_KEY]: {
        promptTokens: 500,
        completionTokens: 200,
        totalTokens: 700,
        estimatedCostUsd: 0.0004,
        requests: 2,
        cacheHits: 5,
        estimated: false,
      },
    });

    const store = createGlobalUsageStore({ debounceMs: 0 });
    const initial = await store.get();
    expect(initial.totalTokens).toBe(700);
    expect(initial.cacheHits).toBe(5);

    // Record an LLM batch with API prompt cache hit + local cache hits
    store.record(
      {
        promptTokens: 1000,
        cachedPromptTokens: 750,
        completionTokens: 300,
        totalTokens: 1300,
        estimatedCostUsd: 0.0006,
        requests: 1,
        cacheHits: 4,
        engineLabel: 'DeepSeek · deepseek-chat',
        isFreeEngine: false,
      },
      {
        eventId: 'batch:req-1',
        scene: 'webpage',
        modelLabel: 'DeepSeek · deepseek-chat',
        dateKey: '2026-12-27',
      },
    );

    // Replay the exact same eventId -> must be deduplicated (zero double counting!)
    store.record(
      {
        promptTokens: 1000,
        cachedPromptTokens: 750,
        completionTokens: 300,
        totalTokens: 1300,
        estimatedCostUsd: 0.0006,
        requests: 1,
        cacheHits: 4,
      },
      {
        eventId: 'batch:req-1',
        scene: 'webpage',
        modelLabel: 'DeepSeek · deepseek-chat',
        dateKey: '2026-12-27',
      },
    );

    // Free engine local cache hits should increment localHits without adding 0-token model rows
    store.record(
      {
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        requests: 0,
        cacheHits: 10,
        engineLabel: '微软免费翻译',
        isFreeEngine: true,
      },
      {
        eventId: 'batch:free-1',
        scene: 'subtitle',
        modelLabel: '微软免费翻译',
        dateKey: '2026-12-27',
      },
    );

    const after = await store.flush();
    expect(after.promptTokens).toBe(1500);
    expect(after.cachedPromptTokens).toBe(750);
    expect(after.completionTokens).toBe(500);
    expect(after.totalTokens).toBe(2000);
    expect(after.requests).toBe(3);
    expect(after.cacheHits).toBe(19);
    expect(after.daily?.['2026-12-27']).toMatchObject({
      in: 1000,
      cachedIn: 750,
      out: 300,
      req: 1,
      localHits: 14,
    });
    expect(after.byScene?.webpage).toMatchObject({ in: 1000, cachedIn: 750, out: 300, localHits: 4 });
    expect(after.byScene?.subtitle).toMatchObject({ in: 0, out: 0, localHits: 10 });
    expect(Object.keys(after.byModel ?? {})).toEqual(['DeepSeek · deepseek-chat']);

    // Feed 35 distinct days -> must prune strictly to newest 30 days
    for (let d = 1; d <= 35; d++) {
      const mm = d <= 30 ? '11' : '12';
      const dd = String(d <= 30 ? d : d - 30).padStart(2, '0');
      store.record(
        { promptTokens: 10, completionTokens: 5, requests: 1 },
        { eventId: `day-${d}`, scene: 'pdf', modelLabel: 'OpenRouter · gpt-4.1-mini', dateKey: `2026-${mm}-${dd}` },
      );
    }
    const pruned = await store.flush();
    expect(Object.keys(pruned.daily ?? {}).length).toBeLessThanOrEqual(30);
    expect(pruned.daily?.['2026-11-01']).toBeUndefined();

    // Reset clears everything cleanly
    const resetState = await store.reset();
    expect(resetState.totalTokens).toBe(0);
    expect(resetState.daily).toEqual({});
    expect(resetState.byModel).toEqual({});
    expect(resetState.byScene).toEqual({});
  });
});
