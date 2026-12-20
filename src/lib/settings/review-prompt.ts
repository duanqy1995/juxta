/**
 * Non-intrusive, policy-compliant review reminder state stored locally in `chrome.storage.local`.
 *
 * Rules:
 * - Zero review gating (never asks for a specific star rating or filters by sentiment).
 * - Only shows after real sustained usage (default: 15+ requests/cache hits AND 3+ days since first seen).
 * - Permanently hides once dismissed or clicked.
 */
import type { UsageMetrics } from '@/types';

export const REVIEW_PROMPT_STORAGE_KEY = 'juxta_review_prompt_v1';
export const REVIEW_PROMPT_MIN_ACTIONS = 15;
export const REVIEW_PROMPT_MIN_DAYS = 3;
export const REVIEW_PROMPT_MIN_AGE_MS = REVIEW_PROMPT_MIN_DAYS * 24 * 60 * 60 * 1000;

export const CHROME_STORE_REVIEWS_URL =
  'https://chromewebstore.google.com/detail/anolamdhnhmfkkhoioapcgkliphnbdkh/reviews?utm_source=extension_popup&utm_medium=review_hint&utm_campaign=rating_growth';

// Edge Add-ons does not serve a separate /reviews sub-route (returns 404); link to the listing page.
export const EDGE_STORE_REVIEWS_URL =
  'https://microsoftedge.microsoft.com/addons/detail/cnhimbpnkbfhbghedbefdbpgohlmcaej?utm_source=extension_popup&utm_medium=review_hint&utm_campaign=rating_growth';

export type ReviewStoreTarget = 'chrome' | 'edge';

export interface ReviewStoreEnv {
  updateUrl?: string;
  userAgent?: string;
  brands?: ReadonlyArray<{ brand: string }>;
}

/**
 * Picks the matching store listing for the review hint:
 * 1. Prefer the manifest `update_url` when installed from a store (so Edge users who
 *    installed via Chrome Web Store still land on the store they can actually review).
 * 2. Fall back to browser brand / UA detection for unpacked or dev builds.
 */
export function resolveReviewStoreTarget(env?: ReviewStoreEnv): ReviewStoreTarget {
  let updateUrl = env?.updateUrl;
  if (updateUrl === undefined && env === undefined) {
    try {
      updateUrl = chrome.runtime?.getManifest?.().update_url;
    } catch {
      // ignore missing runtime API in non-extension contexts
    }
  }
  if (typeof updateUrl === 'string' && updateUrl.length > 0) {
    if (/edge\.microsoft\.com/i.test(updateUrl)) return 'edge';
    if (/clients2\.google\.com/i.test(updateUrl)) return 'chrome';
  }

  const nav =
    env === undefined && typeof globalThis !== 'undefined'
      ? (globalThis.navigator as
          | (Navigator & { userAgentData?: { brands?: ReadonlyArray<{ brand: string }> } })
          | undefined)
      : undefined;
  const brands = env?.brands ?? nav?.userAgentData?.brands;
  if (brands?.some((item) => /Microsoft Edge/i.test(item.brand))) {
    return 'edge';
  }
  const userAgent = env?.userAgent ?? nav?.userAgent ?? '';
  if (/\bEdg(?:e|A|iOS)?\//i.test(userAgent)) {
    return 'edge';
  }
  return 'chrome';
}

export function getStoreReviewsUrl(target: ReviewStoreTarget): string {
  return target === 'edge' ? EDGE_STORE_REVIEWS_URL : CHROME_STORE_REVIEWS_URL;
}

export interface ReviewPromptState {
  firstSeenAt: number;
  dismissedAt?: number;
  clickedAt?: number;
}

export function normalizeReviewPromptState(raw: unknown, now = Date.now()): ReviewPromptState {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  const firstSeenAt =
    obj && typeof obj.firstSeenAt === 'number' && Number.isFinite(obj.firstSeenAt) && obj.firstSeenAt > 0
      ? obj.firstSeenAt
      : now;
  const state: ReviewPromptState = { firstSeenAt };
  if (obj && typeof obj.dismissedAt === 'number' && Number.isFinite(obj.dismissedAt) && obj.dismissedAt > 0) {
    state.dismissedAt = obj.dismissedAt;
  }
  if (obj && typeof obj.clickedAt === 'number' && Number.isFinite(obj.clickedAt) && obj.clickedAt > 0) {
    state.clickedAt = obj.clickedAt;
  }
  return state;
}

export function shouldShowReviewPrompt(
  state: ReviewPromptState | null | undefined,
  usage: Pick<UsageMetrics, 'requests' | 'cacheHits'> | null | undefined,
  now = Date.now(),
): boolean {
  if (!state || !usage) return false;
  if (state.dismissedAt || state.clickedAt) return false;
  if (now - state.firstSeenAt < REVIEW_PROMPT_MIN_AGE_MS) return false;
  const totalActions = (usage.requests ?? 0) + (usage.cacheHits ?? 0);
  return totalActions >= REVIEW_PROMPT_MIN_ACTIONS;
}

export async function ensureReviewPromptState(now = Date.now()): Promise<ReviewPromptState> {
  try {
    const res = await chrome.storage.local.get(REVIEW_PROMPT_STORAGE_KEY);
    const existing = res[REVIEW_PROMPT_STORAGE_KEY];
    const normalized = normalizeReviewPromptState(existing, now);
    if (!existing || typeof (existing as Partial<ReviewPromptState>).firstSeenAt !== 'number') {
      await chrome.storage.local.set({ [REVIEW_PROMPT_STORAGE_KEY]: normalized });
    }
    return normalized;
  } catch {
    return { firstSeenAt: now };
  }
}

export async function markReviewPromptDismissed(now = Date.now()): Promise<ReviewPromptState> {
  const current = await ensureReviewPromptState(now);
  const next: ReviewPromptState = { ...current, dismissedAt: now };
  await chrome.storage.local.set({ [REVIEW_PROMPT_STORAGE_KEY]: next }).catch(() => {});
  return next;
}

export async function markReviewPromptClicked(now = Date.now()): Promise<ReviewPromptState> {
  const current = await ensureReviewPromptState(now);
  const next: ReviewPromptState = { ...current, clickedAt: now };
  await chrome.storage.local.set({ [REVIEW_PROMPT_STORAGE_KEY]: next }).catch(() => {});
  return next;
}
