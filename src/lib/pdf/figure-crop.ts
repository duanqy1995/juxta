import { CAPTION_PREFIX, type PdfLayoutBlock, type PdfRawSpan, type PdfRect } from '@/lib/pdf/layout';

export interface PdfFigureCandidate {
  captionBlockIndex: number;
  captionText: string;
  label: string;
  captionRect: PdfRect;
  /** Estimated top-down PDF-pt bounding box of the figure/table graphic; null if ambiguous. */
  cropRect: PdfRect | null;
}

const MIN_CROP_CSS_PX = 24;
const MIN_FIGURE_REGION_PT = 55;
const DEFAULT_MAX_CROP_SIDE = 1536;

function horizontalOverlapRatio(aLeft: number, aRight: number, bLeft: number, bRight: number): number {
  const overlap = Math.max(0, Math.min(aRight, bRight) - Math.max(aLeft, bLeft));
  const minWidth = Math.max(1, Math.min(aRight - aLeft, bRight - bLeft));
  return overlap / minWidth;
}

/**
 * Crop a CSS-pixel rectangle from a rendered PDF `<canvas>` into a bounded JPEG data URL.
 * Always paints a white backing first so transparent graphics never turn black in JPEG.
 */
export function cropCanvasRegion(
  canvas: HTMLCanvasElement,
  cssRect: PdfRect,
  maxSide = DEFAULT_MAX_CROP_SIDE,
): string | null {
  if (canvas.width === 0 || canvas.height === 0) return null;
  if (cssRect.width < MIN_CROP_CSS_PX || cssRect.height < MIN_CROP_CSS_PX) return null;

  const cssW = canvas.clientWidth || parseFloat(canvas.style.width) || canvas.width;
  const cssH = canvas.clientHeight || parseFloat(canvas.style.height) || canvas.height;
  if (cssW <= 0 || cssH <= 0) return null;

  const scaleX = canvas.width / cssW;
  const scaleY = canvas.height / cssH;

  const sx = Math.max(0, Math.floor(cssRect.left * scaleX));
  const sy = Math.max(0, Math.floor(cssRect.top * scaleY));
  const ex = Math.min(canvas.width, Math.ceil((cssRect.left + cssRect.width) * scaleX));
  const ey = Math.min(canvas.height, Math.ceil((cssRect.top + cssRect.height) * scaleY));
  const sw = ex - sx;
  const sh = ey - sy;
  if (sw < MIN_CROP_CSS_PX || sh < MIN_CROP_CSS_PX) return null;

  const longest = Math.max(sw, sh);
  const ratio = longest > maxSide ? maxSide / longest : 1;
  const dw = Math.max(1, Math.round(sw * ratio));
  const dh = Math.max(1, Math.round(sh * ratio));

  const out = document.createElement('canvas');
  out.width = dw;
  out.height = dh;
  const ctx = out.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, dw, dh);
  ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, dw, dh);
  return out.toDataURL('image/jpeg', 0.86);
}

/**
 * Extract vector PDF text spans falling inside a top-down PDF-pt rectangle, ordered visually
 * line-by-line (top→bottom, left→right). Used as a transparent fallback when no vision LLM is set.
 */
export function extractVectorTextInRect(
  spans: readonly PdfRawSpan[],
  pageHeight: number,
  rectPt: PdfRect,
): string {
  const pad = 2;
  const rLeft = rectPt.left - pad;
  const rTop = rectPt.top - pad;
  const rRight = rectPt.left + rectPt.width + pad;
  const rBottom = rectPt.top + rectPt.height + pad;

  interface PositionedSpan {
    text: string;
    left: number;
    right: number;
    top: number;
    height: number;
  }

  const inside: PositionedSpan[] = [];
  for (const s of spans) {
    if (s.isRotated) continue;
    const text = s.str.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const h = Math.max(4, s.height || 10);
    const w = Math.max(1, s.width || text.length * h * 0.45);
    const top = pageHeight - s.y - h;
    const cx = s.x + w / 2;
    const cy = top + h / 2;
    if (cx >= rLeft && cx <= rRight && cy >= rTop && cy <= rBottom) {
      inside.push({ text, left: s.x, right: s.x + w, top, height: h });
    }
  }

  if (inside.length === 0) return '';

  inside.sort((a, b) => a.top - b.top || a.left - b.left);

  const lines: PositionedSpan[][] = [];
  for (const span of inside) {
    const lastLine = lines[lines.length - 1];
    if (!lastLine) {
      lines.push([span]);
      continue;
    }
    const lineTop = lastLine[0].top;
    const lineHeight = Math.max(lastLine[0].height, span.height, 8);
    if (Math.abs(span.top - lineTop) <= lineHeight * 0.65) {
      lastLine.push(span);
    } else {
      lines.push([span]);
    }
  }

  return lines
    .map((line) => {
      line.sort((a, b) => a.left - b.left);
      let out = '';
      let prevRight = -Infinity;
      for (const span of line) {
        if (out) {
          const gap = span.left - prevRight;
          out += gap > Math.max(14, span.height * 1.4) ? '  |  ' : gap > 1.2 ? ' ' : '';
        }
        out += span.text;
        prevRight = Math.max(prevRight, span.right);
      }
      return out.trim();
    })
    .filter(Boolean)
    .join('\n');
}

/** Find the closest `Figure N` / `Table N` caption block adjacent to a snipped PDF-pt rectangle. */
export function findNearestFigureCaption(
  blocks: readonly PdfLayoutBlock[],
  rectPt: PdfRect,
): string {
  const rLeft = rectPt.left;
  const rRight = rectPt.left + rectPt.width;
  const rTop = rectPt.top;
  const rBottom = rectPt.top + rectPt.height;

  let bestText = '';
  let bestDist = Infinity;

  for (const block of blocks) {
    const trimmed = block.text.trim();
    if (!CAPTION_PREFIX.test(trimmed)) continue;
    const bLeft = block.bbox.left;
    const bRight = block.bbox.left + block.bbox.width;
    const bTop = block.bbox.top;
    const bBottom = block.bbox.top + block.bbox.height;

    if (horizontalOverlapRatio(rLeft, rRight, bLeft, bRight) < 0.25) continue;

    // Caption immediately below (common for figures) or immediately above (common for tables)
    let dist = Infinity;
    if (bTop >= rTop && bTop - rBottom <= 120) {
      dist = Math.max(0, bTop - rBottom);
    } else if (bBottom <= rBottom && rTop - bBottom <= 90) {
      dist = Math.max(0, rTop - bBottom) + 8;
    }

    if (dist < bestDist) {
      bestDist = dist;
      bestText = trimmed;
    }
  }

  return bestText;
}

/**
 * Estimate body-text font size on a page (weighted by text length, excluding captions) so we can
 * distinguish real body paragraphs from smaller in-figure diagram labels when inferring crop bounds.
 */
function estimateBodyFontSize(blocks: readonly PdfLayoutBlock[]): number {
  const weighted: Array<{ size: number; weight: number }> = [];
  for (const b of blocks) {
    const trimmed = b.text.trim();
    if (!trimmed || CAPTION_PREFIX.test(trimmed)) continue;
    if (b.fontSize > 0) {
      weighted.push({ size: b.fontSize, weight: trimmed.length });
    }
  }
  if (weighted.length === 0) return 10;
  weighted.sort((a, b) => a.size - b.size);
  const totalWeight = weighted.reduce((s, e) => s + e.weight, 0);
  let acc = 0;
  for (const entry of weighted) {
    acc += entry.weight;
    if (acc >= totalWeight / 2) return entry.size;
  }
  return weighted[weighted.length - 1].size;
}

/**
 * Determine whether a text block is a genuine page-layout boundary (body paragraph, heading, or
 * adjacent figure/table caption) rather than a short/small embedded label inside a vector diagram.
 */
function isLayoutBoundaryBlock(
  block: PdfLayoutBlock,
  bodyFontSize: number,
  columnWidth: number,
): boolean {
  const trimmed = block.text.trim();
  if (CAPTION_PREFIX.test(trimmed)) return true;
  if (block.isHeading) return true;
  // Embedded diagram labels are typically noticeably smaller than body prose
  if (block.fontSize > 0 && block.fontSize < bodyFontSize * 0.92) return false;
  // Multi-line prose blocks or wide body paragraphs at normal font size are genuine boundaries
  if (block.lineRects.length >= 2 && block.bbox.width >= columnWidth * 0.55) return true;
  if (block.bbox.width >= columnWidth * 0.68 && trimmed.length >= 30) return true;
  return false;
}

/**
 * Detect `Figure N` / `Fig. N` / `Table N` / `Algorithm N` captions on a PDF page and infer the
 * likely bounding box of their accompanying graphic so users can click a 1-tap quick button.
 */
export function detectFigureCandidates(
  blocks: readonly PdfLayoutBlock[],
  pageWidth: number,
  pageHeight: number,
): PdfFigureCandidate[] {
  if (blocks.length === 0 || pageWidth <= 0 || pageHeight <= 0) return [];

  const candidates: PdfFigureCandidate[] = [];
  const marginX = Math.max(18, pageWidth * 0.05);
  const topMargin = Math.max(20, pageHeight * 0.04);
  const bottomMargin = Math.max(20, pageHeight * 0.05);
  const bodyFontSize = estimateBodyFontSize(blocks);

  for (const block of blocks) {
    const trimmed = block.text.trim();
    const match = CAPTION_PREFIX.exec(trimmed);
    if (!match) continue;

    const label = match[0].replace(/[:.\s]+$/, '');
    const isTableLike = /^(Table|Algorithm)/i.test(match[1]);
    const cap = block.bbox;

    // Determine horizontal extent: single-column vs full-width spanning figure
    const isSingleColumn = cap.width < pageWidth * 0.56;
    let cropLeft = marginX;
    let cropRight = pageWidth - marginX;
    if (isSingleColumn) {
      const centerX = cap.left + cap.width / 2;
      if (centerX < pageWidth * 0.5) {
        cropLeft = Math.max(marginX * 0.6, Math.min(cap.left - 8, pageWidth * 0.06));
        cropRight = Math.min(pageWidth * 0.5, Math.max(cap.left + cap.width + 8, pageWidth * 0.49));
      } else {
        cropLeft = Math.max(pageWidth * 0.5, Math.min(cap.left - 8, pageWidth * 0.51));
        cropRight = Math.min(
          pageWidth - marginX * 0.6,
          Math.max(cap.left + cap.width + 8, pageWidth * 0.94),
        );
      }
    } else {
      cropLeft = Math.max(12, Math.min(cap.left - 10, marginX));
      cropRight = Math.min(pageWidth - 12, Math.max(cap.left + cap.width + 10, pageWidth - marginX));
    }

    const columnWidth = Math.max(80, cropRight - cropLeft);

    // Find closest genuine boundary block directly above and below within the same horizontal band,
    // skipping small/narrow vector diagram labels embedded inside the figure itself.
    let prevBottom = topMargin;
    let nextTop = pageHeight - bottomMargin;
    for (const other of blocks) {
      if (other.index === block.index) continue;
      if (!isLayoutBoundaryBlock(other, bodyFontSize, columnWidth)) continue;
      const oLeft = other.bbox.left;
      const oRight = other.bbox.left + other.bbox.width;
      if (horizontalOverlapRatio(cropLeft, cropRight, oLeft, oRight) < 0.2) continue;

      const oBottom = other.bbox.top + other.bbox.height;
      if (oBottom <= cap.top + 2 && oBottom > prevBottom) {
        prevBottom = oBottom;
      }
      if (other.bbox.top >= cap.top + cap.height - 2 && other.bbox.top < nextTop) {
        nextTop = other.bbox.top;
      }
    }

    const aboveTop = Math.min(cap.top, prevBottom + 4);
    const aboveHeight = Math.max(0, cap.top - 4 - aboveTop);

    const belowTop = cap.top + cap.height + 4;
    const belowHeight = Math.max(0, nextTop - 4 - belowTop);

    let cropRect: PdfRect | null = null;
    if (isTableLike) {
      if (belowHeight >= MIN_FIGURE_REGION_PT && belowHeight >= aboveHeight) {
        cropRect = {
          left: cropLeft,
          top: belowTop,
          width: Math.max(40, cropRight - cropLeft),
          height: belowHeight,
        };
      } else if (aboveHeight >= MIN_FIGURE_REGION_PT) {
        cropRect = {
          left: cropLeft,
          top: aboveTop,
          width: Math.max(40, cropRight - cropLeft),
          height: aboveHeight,
        };
      }
    } else if (aboveHeight >= MIN_FIGURE_REGION_PT) {
      cropRect = {
        left: cropLeft,
        top: aboveTop,
        width: Math.max(40, cropRight - cropLeft),
        height: aboveHeight,
      };
    }

    candidates.push({
      captionBlockIndex: block.index,
      captionText: trimmed,
      label,
      captionRect: cap,
      cropRect,
    });
  }

  return candidates;
}
