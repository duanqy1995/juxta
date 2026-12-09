import { describe, expect, it } from 'vitest';
import {
  POPOVER_GAP,
  POPOVER_MARGIN,
  POPOVER_MIN_HEIGHT,
  POPOVER_MIN_WIDTH,
  clampPopoverPosition,
  clampResizedCard,
  computeCardPlacement,
  computeInitialCardMetrics,
} from '@/lib/page/popover-layout';

describe('selection popover layout helpers', () => {
  const viewport = { width: 1440, height: 900 };

  it('scales initial width for short phrases, paragraphs, and explain mode, while honoring user-resized size', () => {
    const short = computeInitialCardMetrics(24, 'translate', viewport, null);
    expect(short.width).toBe(380);
    expect(short.height).toBeUndefined();
    expect(short.maxHeight).toBe(630);

    const paragraph = computeInitialCardMetrics(180, 'translate', viewport, null);
    expect(paragraph.width).toBe(480);

    const longParagraph = computeInitialCardMetrics(520, 'translate', viewport, null);
    expect(longParagraph.width).toBe(540);

    const explainShort = computeInitialCardMetrics(18, 'explain', viewport, null);
    expect(explainShort.width).toBe(480);

    const withUserSize = computeInitialCardMetrics(24, 'translate', viewport, {
      width: 620,
      height: 460,
    });
    expect(withUserSize.width).toBe(620);
    expect(withUserSize.height).toBe(460);

    // Clamps to narrow mobile/split-screen viewports cleanly
    const narrow = computeInitialCardMetrics(520, 'translate', { width: 360, height: 600 }, null);
    expect(narrow.width).toBe(360 - POPOVER_MARGIN * 2);
  });

  it('places card below when space permits, above when near bottom, and grows upward when locked above', () => {
    const topSelection = { left: 100, top: 120, right: 500, bottom: 200, width: 400, height: 80 };
    const below = computeCardPlacement(topSelection, 480, 260, viewport);
    expect(below.side).toBe('below');
    expect(below.top).toBe(200 + POPOVER_GAP);
    expect(below.left).toBe(100);

    // Selection near the bottom: card opens above it
    const bottomSelection = { left: 100, top: 680, right: 500, bottom: 780, width: 400, height: 100 };
    const aboveInitial = computeCardPlacement(bottomSelection, 480, 220, viewport);
    expect(aboveInitial.side).toBe('above');
    expect(aboveInitial.top).toBe(680 - 220 - POPOVER_GAP);

    // As streaming text grows card height from 220 -> 360 while locked 'above', top shifts upward
    // instead of expanding downward over the selected text!
    const aboveGrown = computeCardPlacement(bottomSelection, 480, 360, viewport, aboveInitial.side);
    expect(aboveGrown.side).toBe('above');
    expect(aboveGrown.top).toBe(680 - 360 - POPOVER_GAP);
    expect(aboveGrown.top + 360).toBeLessThanOrEqual(bottomSelection.top - POPOVER_GAP);
  });

  it('clamps dragged and resized dimensions within viewport bounds', () => {
    const clampedPos = clampPopoverPosition(1300, 820, 480, 300, viewport);
    expect(clampedPos.left).toBe(viewport.width - 480 - POPOVER_MARGIN);
    expect(clampedPos.top).toBe(viewport.height - 300 - POPOVER_MARGIN);

    const minResized = clampResizedCard(400, 300, -300, -250, 100, 100, viewport);
    expect(minResized.width).toBe(POPOVER_MIN_WIDTH);
    expect(minResized.height).toBe(POPOVER_MIN_HEIGHT);

    const maxResized = clampResizedCard(400, 300, 2000, 2000, 1000, 500, viewport);
    expect(maxResized.width).toBe(viewport.width - 1000 - POPOVER_MARGIN);
    expect(maxResized.height).toBe(viewport.height - 500 - POPOVER_MARGIN);
  });
});
