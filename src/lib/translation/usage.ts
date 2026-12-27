import { t } from '@/lib/i18n';
import { isLoopbackUrl } from '@/lib/llm/transport';
import {
  USAGE_SCENE_IDS,
  type ProviderProfile,
  type UsageBucket,
  type UsageMetrics,
  type UsageModelBucket,
  type UsageSceneId,
} from '@/types';

export const GLOBAL_USAGE_STORAGE_KEY = 'juxta_global_usage_v1';

const MAX_DAILY_BUCKETS = 30;
const MAX_MODEL_BUCKETS = 12;
const MAX_SEEN_EVENT_IDS = 512;
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

interface ModelPrice {
  pattern: RegExp;
  inputPerMillion: number;
  outputPerMillion: number;
  /** Multiplier applied to cached prompt tokens relative to `inputPerMillion`. */
  cacheReadDiscount: number;
}

const MODEL_PRICES: ModelPrice[] = [
  {
    pattern: /deepseek.*reasoner|deepseek-r1/i,
    inputPerMillion: 0.55,
    outputPerMillion: 2.19,
    cacheReadDiscount: 0.25,
  },
  {
    pattern: /deepseek/i,
    inputPerMillion: 0.27,
    outputPerMillion: 1.1,
    cacheReadDiscount: 0.25,
  },
  {
    pattern: /gpt-4\.1-mini|gpt-4\.1-nano|gpt-5.*nano/i,
    inputPerMillion: 0.15,
    outputPerMillion: 0.6,
    cacheReadDiscount: 0.25,
  },
  {
    pattern: /gpt-4o-mini/i,
    inputPerMillion: 0.15,
    outputPerMillion: 0.6,
    cacheReadDiscount: 0.5,
  },
  {
    pattern: /gpt-4\.1|gpt-5/i,
    inputPerMillion: 2.0,
    outputPerMillion: 8.0,
    cacheReadDiscount: 0.25,
  },
  {
    pattern: /gpt-4o/i,
    inputPerMillion: 2.5,
    outputPerMillion: 10.0,
    cacheReadDiscount: 0.5,
  },
  {
    pattern: /claude.*haiku/i,
    inputPerMillion: 0.8,
    outputPerMillion: 4.0,
    cacheReadDiscount: 0.1,
  },
  {
    pattern: /claude.*sonnet/i,
    inputPerMillion: 3.0,
    outputPerMillion: 15.0,
    cacheReadDiscount: 0.1,
  },
  {
    pattern: /gemini.*flash/i,
    inputPerMillion: 0.1,
    outputPerMillion: 0.4,
    cacheReadDiscount: 0.25,
  },
  {
    pattern: /gemini.*pro/i,
    inputPerMillion: 1.25,
    outputPerMillion: 5.0,
    cacheReadDiscount: 0.25,
  },
  {
    pattern: /qwen.*turbo|qwen.*flash/i,
    inputPerMillion: 0.08,
    outputPerMillion: 0.2,
    cacheReadDiscount: 0.2,
  },
  {
    pattern: /qwen/i,
    inputPerMillion: 0.3,
    outputPerMillion: 0.9,
    cacheReadDiscount: 0.2,
  },
];

export { isLoopbackUrl };

export interface UsageRecordMeta {
  /** Unique operation ID; duplicate IDs are ignored so retries/re-deliveries never double-count. */
  eventId?: string;
  scene?: UsageSceneId;
  modelLabel?: string;
  /** Optional `YYYY-MM-DD` override for deterministic testing. */
  dateKey?: string;
}

function isSafeKey(key: string): boolean {
  return Boolean(key && !UNSAFE_KEYS.has(key));
}

function safeInt(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0;
}

function safeCost(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Number(v.toFixed(8)) : 0;
}

export function formatLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function estimateTextTokens(text: string): number {
  if (!text) return 0;
  const cjk = text.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g)?.length ?? 0;
  const rest = Math.max(0, text.length - cjk);
  return Math.max(1, Math.ceil(cjk * 0.85 + rest / 3.8));
}

export function estimateCostUsd(
  profile: ProviderProfile,
  promptTokens: number,
  completionTokens: number,
  cachedPromptTokens = 0,
): number {
  if (!/^https?:/i.test(profile.baseUrl.trim())) return 0;
  if (isLoopbackUrl(profile.baseUrl)) return 0;

  const matched = MODEL_PRICES.find((p) => p.pattern.test(profile.model));
  const inputRate = profile.inputPricePerMillion ?? matched?.inputPerMillion ?? 0.3;
  const outputRate = profile.outputPricePerMillion ?? matched?.outputPerMillion ?? 1.0;
  const cacheDiscount = matched?.cacheReadDiscount ?? 0.25;

  const safePrompt = Math.max(0, promptTokens);
  const safeCached = Math.min(safePrompt, Math.max(0, cachedPromptTokens));
  const uncachedPrompt = safePrompt - safeCached;

  return (
    ((uncachedPrompt + safeCached * cacheDiscount) * inputRate +
      Math.max(0, completionTokens) * outputRate) /
    1_000_000
  );
}

export function createEmptyBucket(): UsageBucket {
  return {
    in: 0,
    cachedIn: 0,
    out: 0,
    req: 0,
    localHits: 0,
    cost: 0,
  };
}

export function createEmptyUsage(engineLabel?: string, isFreeEngine?: boolean): UsageMetrics {
  return {
    promptTokens: 0,
    cachedPromptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    estimatedCostUsd: 0,
    requests: 0,
    freeRequests: 0,
    cacheHits: 0,
    estimated: false,
    estimatedRequests: 0,
    engineLabel,
    isFreeEngine,
  };
}

export function mergeUsage(base: UsageMetrics, delta: Partial<UsageMetrics>): UsageMetrics {
  const promptDelta = safeInt(delta.promptTokens);
  const cachedDelta = Math.min(promptDelta, safeInt(delta.cachedPromptTokens));
  const completionDelta = safeInt(delta.completionTokens);
  const promptTokens = base.promptTokens + promptDelta;
  const cachedPromptTokens = Math.min(
    promptTokens,
    (base.cachedPromptTokens ?? 0) + cachedDelta,
  );
  const completionTokens = base.completionTokens + completionDelta;
  const totalTokens =
    base.totalTokens +
    (delta.totalTokens !== undefined && delta.totalTokens >= promptDelta + completionDelta
      ? safeInt(delta.totalTokens)
      : promptDelta + completionDelta);

  return {
    ...base,
    promptTokens,
    cachedPromptTokens,
    completionTokens,
    totalTokens,
    estimatedCostUsd: safeCost(base.estimatedCostUsd + (delta.estimatedCostUsd ?? 0)),
    requests: base.requests + safeInt(delta.requests),
    freeRequests: (base.freeRequests ?? 0) + safeInt(delta.freeRequests),
    cacheHits: base.cacheHits + safeInt(delta.cacheHits),
    estimated: base.estimated || Boolean(delta.estimated),
    estimatedRequests: (base.estimatedRequests ?? 0) + safeInt(delta.estimatedRequests),
    engineLabel: delta.engineLabel ?? base.engineLabel,
    isFreeEngine: delta.isFreeEngine ?? base.isFreeEngine,
  };
}

export function formatCompactTokens(tokens: number): string {
  const n = Math.max(0, Math.round(tokens || 0));
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export function formatUsageSummary(usage: UsageMetrics | undefined): string {
  if (!usage) return '';
  if (usage.isFreeEngine && usage.totalTokens === 0) {
    return usage.engineLabel || t('usage.freeEngine');
  }
  if (usage.totalTokens === 0 && usage.cacheHits > 0) {
    return t('usage.cacheHits', { count: usage.cacheHits });
  }
  const tokensStr = formatCompactTokens(usage.totalTokens);
  const prefix = usage.estimated ? '~' : '';
  return `${prefix}${tokensStr} tok`;
}

function sanitizeBucket(raw: unknown): UsageBucket | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const b = raw as Partial<UsageBucket>;
  const inTok = safeInt(b.in);
  const cachedIn = Math.min(inTok, safeInt(b.cachedIn));
  const outTok = safeInt(b.out);
  const req = safeInt(b.req);
  const localHits = safeInt(b.localHits);
  const cost = safeCost(b.cost);
  if (inTok === 0 && outTok === 0 && req === 0 && localHits === 0) return null;
  return { in: inTok, cachedIn, out: outTok, req, localHits, cost };
}

function pruneDailyBuckets(
  daily: Record<string, UsageBucket>,
  maxDays = MAX_DAILY_BUCKETS,
): Record<string, UsageBucket> {
  const keys = Object.keys(daily)
    .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k) && isSafeKey(k))
    .sort();
  const kept = keys.slice(-maxDays);
  const out: Record<string, UsageBucket> = {};
  for (const k of kept) {
    const b = daily[k];
    if (b) out[k] = b;
  }
  return out;
}

function pruneModelBuckets(
  models: Record<string, UsageModelBucket>,
  maxModels = MAX_MODEL_BUCKETS,
): Record<string, UsageModelBucket> {
  const entries = Object.entries(models)
    .filter(([k, v]) => isSafeKey(k) && Boolean(v))
    .sort((a, b) => b[1].in + b[1].out - (a[1].in + a[1].out) || b[1].updatedAt - a[1].updatedAt)
    .slice(0, maxModels);
  return Object.fromEntries(entries);
}

/** Upgrade and sanitize persisted usage snapshot from `chrome.storage.local`. */
export function normalizeStoredUsage(raw: unknown): UsageMetrics {
  const empty = {
    ...createEmptyUsage(t('common.all'), false),
    daily: {},
    byModel: {},
    byScene: {},
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return empty;
  const r = raw as Partial<UsageMetrics>;
  const base = mergeUsage(empty, r);

  const daily: Record<string, UsageBucket> = {};
  if (r.daily && typeof r.daily === 'object' && !Array.isArray(r.daily)) {
    for (const [k, v] of Object.entries(r.daily)) {
      if (!Object.hasOwn(r.daily, k) || !/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
      const clean = sanitizeBucket(v);
      if (clean) daily[k] = clean;
    }
  }

  const byModel: Record<string, UsageModelBucket> = {};
  if (r.byModel && typeof r.byModel === 'object' && !Array.isArray(r.byModel)) {
    for (const [k, v] of Object.entries(r.byModel)) {
      if (!Object.hasOwn(r.byModel, k) || !isSafeKey(k)) continue;
      const clean = sanitizeBucket(v);
      if (!clean) continue;
      const mv = v as Partial<UsageModelBucket>;
      byModel[k.slice(0, 120)] = {
        ...clean,
        label:
          typeof mv.label === 'string' && mv.label.trim()
            ? mv.label.trim().slice(0, 120)
            : k.slice(0, 120),
        updatedAt: safeInt(mv.updatedAt),
      };
    }
  }

  const byScene: Partial<Record<UsageSceneId, UsageBucket>> = {};
  if (r.byScene && typeof r.byScene === 'object' && !Array.isArray(r.byScene)) {
    for (const scene of USAGE_SCENE_IDS) {
      const clean = sanitizeBucket((r.byScene as Record<string, unknown>)[scene]);
      if (clean) byScene[scene] = clean;
    }
  }

  return {
    ...base,
    engineLabel: t('common.all'),
    isFreeEngine: false,
    updatedAt: safeInt(r.updatedAt) || undefined,
    daily: pruneDailyBuckets(daily),
    byModel: pruneModelBuckets(byModel),
    byScene,
  };
}

/**
 * Persistent global usage accumulator backed by `chrome.storage.local`:
 * - Strictly incremental O(1) counters + bounded 30-day / 12-model / 6-scene rollups (< 4 KB total).
 * - Deduplicates repeated `eventId`s via a 512-entry FIFO ring so retries never double-count.
 * - Debounces storage writes to avoid I/O churn during multi-batch page/video streaming.
 */
export function createGlobalUsageStore(options?: { debounceMs?: number }) {
  const debounceMs = options?.debounceMs ?? 400;
  let current: UsageMetrics = normalizeStoredUsage(undefined);
  let loaded: Promise<void> | null = null;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingWrite: Promise<void> | null = null;
  let resetEpoch = 0;
  const seenEventIds = new Set<string>();

  const ensureLoaded = (): Promise<void> => {
    loaded ??=
      typeof chrome !== 'undefined' && chrome.storage?.local
        ? chrome.storage.local
            .get(GLOBAL_USAGE_STORAGE_KEY)
            .then((res) => {
              const stored = res[GLOBAL_USAGE_STORAGE_KEY];
              if (stored && typeof stored === 'object') {
                current = normalizeStoredUsage(stored);
              }
            })
            .catch(() => {})
        : Promise.resolve();
    return loaded;
  };

  const persistNow = (): Promise<void> => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    const snapshot = current;
    const write =
      typeof chrome !== 'undefined' && chrome.storage?.local
        ? chrome.storage.local
            .set({ [GLOBAL_USAGE_STORAGE_KEY]: snapshot })
            .catch(() => {})
        : Promise.resolve();
    pendingWrite = write;
    return write;
  };

  const schedulePersist = (): void => {
    if (debounceMs <= 0) {
      void persistNow();
      return;
    }
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void persistNow();
    }, debounceMs);
  };

  return {
    async get(): Promise<UsageMetrics> {
      await ensureLoaded();
      return current;
    },

    record(delta: Partial<UsageMetrics> | undefined, meta?: UsageRecordMeta): void {
      if (!delta) return;

      const isFree = Boolean(delta.isFreeEngine);
      const p = isFree ? 0 : safeInt(delta.promptTokens);
      const cachedP = isFree ? 0 : Math.min(p, safeInt(delta.cachedPromptTokens));
      const out = isFree ? 0 : safeInt(delta.completionTokens);
      const rawTot = isFree ? 0 : safeInt(delta.totalTokens);
      const tot = Math.max(p + out, rawTot);
      const rawReq = safeInt(delta.requests);
      const llmReq = isFree ? 0 : rawReq;
      const freeReq = isFree ? rawReq : 0;
      const hits = safeInt(delta.cacheHits);
      const cost = isFree ? 0 : safeCost(delta.estimatedCostUsd);
      const estReq = !isFree && delta.estimated && llmReq > 0 ? llmReq : 0;

      if (p === 0 && out === 0 && llmReq === 0 && freeReq === 0 && hits === 0) {
        return;
      }

      const eventId = meta?.eventId?.trim();
      if (eventId) {
        if (seenEventIds.has(eventId)) return;
        seenEventIds.add(eventId);
        if (seenEventIds.size > MAX_SEEN_EVENT_IDS) {
          const oldest = seenEventIds.values().next().value;
          if (oldest !== undefined) seenEventIds.delete(oldest);
        }
      }

      const epoch = resetEpoch;
      const dateKey =
        meta?.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(meta.dateKey)
          ? meta.dateKey
          : formatLocalDateKey();
      const scene =
        meta?.scene && (USAGE_SCENE_IDS as readonly string[]).includes(meta.scene)
          ? meta.scene
          : undefined;
      const rawModelLabel = (meta?.modelLabel ?? delta.engineLabel ?? '').trim().slice(0, 120);

      ensureLoaded().then(() => {
        if (epoch !== resetEpoch) return;
        const now = Date.now();

        const nextDaily = { ...(current.daily ?? {}) };
        const dayPrev = nextDaily[dateKey] ?? createEmptyBucket();
        nextDaily[dateKey] = {
          in: dayPrev.in + p,
          cachedIn: Math.min(dayPrev.in + p, dayPrev.cachedIn + cachedP),
          out: dayPrev.out + out,
          req: dayPrev.req + llmReq,
          localHits: dayPrev.localHits + hits,
          cost: safeCost(dayPrev.cost + cost),
        };

        const nextByScene: Partial<Record<UsageSceneId, UsageBucket>> = {
          ...(current.byScene ?? {}),
        };
        if (scene) {
          const scenePrev = nextByScene[scene] ?? createEmptyBucket();
          nextByScene[scene] = {
            in: scenePrev.in + p,
            cachedIn: Math.min(scenePrev.in + p, scenePrev.cachedIn + cachedP),
            out: scenePrev.out + out,
            req: scenePrev.req + llmReq,
            localHits: scenePrev.localHits + hits,
            cost: safeCost(scenePrev.cost + cost),
          };
        }

        const nextByModel = { ...(current.byModel ?? {}) };
        if (!isFree && rawModelLabel && isSafeKey(rawModelLabel) && (p > 0 || out > 0 || llmReq > 0)) {
          const modelPrev = nextByModel[rawModelLabel] ?? {
            ...createEmptyBucket(),
            label: rawModelLabel,
            updatedAt: now,
          };
          nextByModel[rawModelLabel] = {
            label: rawModelLabel,
            updatedAt: now,
            in: modelPrev.in + p,
            cachedIn: Math.min(modelPrev.in + p, modelPrev.cachedIn + cachedP),
            out: modelPrev.out + out,
            req: modelPrev.req + llmReq,
            localHits: modelPrev.localHits + hits,
            cost: safeCost(modelPrev.cost + cost),
          };
        }

        const nextPrompt = current.promptTokens + p;
        const nextCachedPrompt = Math.min(
          nextPrompt,
          (current.cachedPromptTokens ?? 0) + cachedP,
        );
        const nextCompletion = current.completionTokens + out;

        current = {
          promptTokens: nextPrompt,
          cachedPromptTokens: nextCachedPrompt,
          completionTokens: nextCompletion,
          totalTokens: current.totalTokens + tot,
          estimatedCostUsd: safeCost(current.estimatedCostUsd + cost),
          requests: current.requests + llmReq,
          freeRequests: (current.freeRequests ?? 0) + freeReq,
          cacheHits: current.cacheHits + hits,
          estimated: (current.estimatedRequests ?? 0) + estReq > 0,
          estimatedRequests: (current.estimatedRequests ?? 0) + estReq,
          engineLabel: t('common.all'),
          isFreeEngine: false,
          updatedAt: now,
          daily: pruneDailyBuckets(nextDaily),
          byModel: pruneModelBuckets(nextByModel),
          byScene: nextByScene,
        };

        schedulePersist();
      });
    },

    async flush(): Promise<UsageMetrics> {
      await ensureLoaded();
      if (saveTimer) {
        await persistNow();
      } else if (pendingWrite) {
        await pendingWrite;
      }
      return current;
    },

    async reset(): Promise<UsageMetrics> {
      resetEpoch++;
      seenEventIds.clear();
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      current = normalizeStoredUsage(undefined);
      loaded = Promise.resolve();
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        await chrome.storage.local.set({ [GLOBAL_USAGE_STORAGE_KEY]: current }).catch(() => {});
      }
      return current;
    },
  };
}
