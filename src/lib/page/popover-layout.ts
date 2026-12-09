import type { TextActionMode } from '@/types';

export interface ViewportSize {
  width: number;
  height: number;
}

export interface SelectionRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface CardSize {
  width: number;
  height?: number;
}

export type PlacementSide = 'below' | 'above';

export const POPOVER_MIN_WIDTH = 320;
export const POPOVER_MIN_HEIGHT = 200;
export const POPOVER_MARGIN = 12;
export const POPOVER_GAP = 8;

export function clampPopoverPosition(
  left: number,
  top: number,
  width: number,
  height: number,
  viewport: ViewportSize,
  margin = POPOVER_MARGIN,
): { left: number; top: number } {
  const maxLeft = Math.max(margin, viewport.width - width - margin);
  const maxTop = Math.max(margin, viewport.height - height - margin);
  return {
    left: Math.max(margin, Math.min(left, maxLeft)),
    top: Math.max(margin, Math.min(top, maxTop)),
  };
}

/**
 * Choose a comfortable initial card width & maxHeight based on selection length, action mode,
 * viewport size, and any size previously chosen by the user in this session.
 */
export function computeInitialCardMetrics(
  textLength: number,
  mode: TextActionMode,
  viewport: ViewportSize,
  userSize: CardSize | null,
): { width: number; height?: number; maxHeight: number } {
  const maxAllowedW = Math.max(240, viewport.width - POPOVER_MARGIN * 2);
  const maxAllowedH = Math.max(POPOVER_MIN_HEIGHT, viewport.height - POPOVER_MARGIN * 2);
  const minW = Math.min(POPOVER_MIN_WIDTH, maxAllowedW);

  const autoWidth =
    textLength >= 350 ? 540 : textLength >= 100 || mode === 'explain' ? 480 : 380;
  const preferredW = userSize?.width ?? autoWidth;
  const width = Math.round(Math.max(minW, Math.min(preferredW, maxAllowedW)));

  const defaultMaxHeight = Math.round(Math.min(viewport.height * 0.7, 640, maxAllowedH));
  if (userSize?.height !== undefined) {
    const height = Math.round(Math.max(POPOVER_MIN_HEIGHT, Math.min(userSize.height, maxAllowedH)));
    return { width, height, maxHeight: maxAllowedH };
  }

  return { width, maxHeight: Math.max(POPOVER_MIN_HEIGHT, defaultMaxHeight) };
}

/**
 * Place the card cleanly below or above the selection without overlapping it when space permits.
 * When `lockedSide` is `'above'`, re-calling this as the card grows during streaming shifts `top`
 * upward so expanding content never covers the selected paragraph below.
 */
export function computeCardPlacement(
  rect: SelectionRect,
  cardWidth: number,
  cardHeight: number,
  viewport: ViewportSize,
  lockedSide?: PlacementSide,
): { left: number; top: number; side: PlacementSide } {
  const spaceBelow = viewport.height - rect.bottom - POPOVER_MARGIN;
  const spaceAbove = rect.top - POPOVER_MARGIN;

  const side: PlacementSide =
    lockedSide ??
    (spaceBelow >= cardHeight + POPOVER_GAP || spaceBelow >= spaceAbove ? 'below' : 'above');

  const rawTop =
    side === 'below' ? rect.bottom + POPOVER_GAP : rect.top - cardHeight - POPOVER_GAP;
  const clamped = clampPopoverPosition(rect.left, rawTop, cardWidth, cardHeight, viewport);
  return { left: Math.round(clamped.left), top: Math.round(clamped.top), side };
}

export function clampResizedCard(
  startWidth: number,
  startHeight: number,
  dx: number,
  dy: number,
  cardLeft: number,
  cardTop: number,
  viewport: ViewportSize,
): { width: number; height: number } {
  const maxWidth = Math.max(POPOVER_MIN_WIDTH, viewport.width - cardLeft - POPOVER_MARGIN);
  const maxHeight = Math.max(POPOVER_MIN_HEIGHT, viewport.height - cardTop - POPOVER_MARGIN);
  return {
    width: Math.round(Math.max(POPOVER_MIN_WIDTH, Math.min(startWidth + dx, maxWidth))),
    height: Math.round(Math.max(POPOVER_MIN_HEIGHT, Math.min(startHeight + dy, maxHeight))),
  };
}
