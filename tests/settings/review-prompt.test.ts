import { describe, expect, it } from 'vitest';
import {
  REVIEW_PROMPT_MIN_ACTIONS,
  REVIEW_PROMPT_MIN_AGE_MS,
  normalizeReviewPromptState,
  shouldShowReviewPrompt,
} from '@/lib/settings/review-prompt';

describe('review-prompt helpers', () => {
  const now = 1_800_000_000_000;

  it('normalizes missing or invalid stored state with safe defaults', () => {
    expect(normalizeReviewPromptState(null, now)).toEqual({ firstSeenAt: now });
    expect(normalizeReviewPromptState({ firstSeenAt: -5 }, now)).toEqual({ firstSeenAt: now });
    expect(
      normalizeReviewPromptState({ firstSeenAt: now - 1000, dismissedAt: now }, now),
    ).toEqual({
      firstSeenAt: now - 1000,
      dismissedAt: now,
    });
  });

  it('only displays after both sustained age (3d) and usage (15 actions) thresholds are met', () => {
    const young = { firstSeenAt: now - REVIEW_PROMPT_MIN_AGE_MS + 10_000 };
    const mature = { firstSeenAt: now - REVIEW_PROMPT_MIN_AGE_MS };

    // Not enough days
    expect(shouldShowReviewPrompt(young, { requests: 50, cacheHits: 0 }, now)).toBe(false);
    // Not enough actions
    expect(
      shouldShowReviewPrompt(mature, { requests: REVIEW_PROMPT_MIN_ACTIONS - 1, cacheHits: 0 }, now),
    ).toBe(false);
    // Exact threshold reached (requests + cacheHits)
    expect(
      shouldShowReviewPrompt(mature, { requests: 10, cacheHits: REVIEW_PROMPT_MIN_ACTIONS - 10 }, now),
    ).toBe(true);
    // Null inputs never throw or show
    expect(shouldShowReviewPrompt(null, { requests: 50, cacheHits: 0 }, now)).toBe(false);
    expect(shouldShowReviewPrompt(mature, null, now)).toBe(false);
  });

  it('stays permanently hidden after dismiss or click', () => {
    const mature = { firstSeenAt: now - REVIEW_PROMPT_MIN_AGE_MS * 2 };
    const heavyUsage = { requests: 100, cacheHits: 50 };

    expect(shouldShowReviewPrompt({ ...mature, dismissedAt: now }, heavyUsage, now)).toBe(false);
    expect(shouldShowReviewPrompt({ ...mature, clickedAt: now }, heavyUsage, now)).toBe(false);
  });
});
