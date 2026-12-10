import { describe, expect, it } from 'vitest';
import {
  detectFigureCandidates,
  extractVectorTextInRect,
  findNearestFigureCaption,
} from '@/lib/pdf/figure-crop';
import type { PdfLayoutBlock, PdfRawSpan } from '@/lib/pdf/layout';

function makeBlock(
  index: number,
  text: string,
  left: number,
  top: number,
  width: number,
  height: number,
  fontSize = 11,
): PdfLayoutBlock {
  return {
    index,
    text,
    isHeading: false,
    fontSize,
    textAlign: 'left',
    bbox: { left, top, width, height },
    lineRects: [{ left, top, width, height }],
  };
}

describe('PDF figure crop & vector fallback helpers', () => {
  it('extracts vector spans inside the cropped rectangle in reading order and ignores rotated watermarks', () => {
    const pageHeight = 800;
    // PDF y is bottom-up: top = pageHeight - y - height
    const spans: PdfRawSpan[] = [
      { str: 'Standard ENV', x: 100, y: 650, width: 80, height: 10 }, // top=140
      { str: 'Perturbed ENV', x: 260, y: 650, width: 90, height: 10 }, // top=140
      { str: 'Small Delta', x: 100, y: 610, width: 70, height: 10 }, // top=180
      { str: 'Outside body text', x: 100, y: 300, width: 120, height: 10 }, // top=490 (outside)
      { str: 'arXiv:2501.00001', x: 110, y: 640, width: 12, height: 120, isRotated: true }, // rotated
    ];

    const extracted = extractVectorTextInRect(spans, pageHeight, {
      left: 80,
      top: 120,
      width: 300,
      height: 100,
    });

    expect(extracted).toContain('Standard ENV');
    expect(extracted).toContain('Perturbed ENV');
    expect(extracted).toContain('Small Delta');
    expect(extracted).not.toContain('Outside body text');
    expect(extracted).not.toContain('arXiv:2501');
    expect(extracted.indexOf('Standard ENV')).toBeLessThan(extracted.indexOf('Small Delta'));
  });

  it('detects Figure captions (graphic above) and Table captions (content below) and finds nearest caption for manual snip', () => {
    const blocks: PdfLayoutBlock[] = [
      makeBlock(0, 'Introduction paragraph before the diagram.', 50, 60, 495, 40),
      // Diagram spans roughly y=105..310
      makeBlock(1, 'Figure 1: Overview of semantic learning vs shortcutting.', 50, 320, 495, 24),
      makeBlock(2, 'Body paragraph discussing Figure 1 results.', 50, 360, 495, 50),
      makeBlock(3, 'Table 1: Benchmark scores across tasks.', 50, 440, 495, 20),
      // Table spans roughly y=465..620
      makeBlock(4, 'Discussion section below the table.', 50, 640, 495, 40),
    ];

    const candidates = detectFigureCandidates(blocks, 595, 842);
    expect(candidates).toHaveLength(2);

    const fig1 = candidates[0];
    expect(fig1.label).toBe('Figure 1');
    expect(fig1.cropRect).not.toBeNull();
    expect(fig1.cropRect!.top).toBeGreaterThanOrEqual(100);
    expect(fig1.cropRect!.top + fig1.cropRect!.height).toBeLessThanOrEqual(320);
    expect(fig1.cropRect!.height).toBeGreaterThan(150);

    const tab1 = candidates[1];
    expect(tab1.label).toBe('Table 1');
    expect(tab1.cropRect).not.toBeNull();
    expect(tab1.cropRect!.top).toBeGreaterThanOrEqual(460);
    expect(tab1.cropRect!.height).toBeGreaterThan(120);

    const matchedCaption = findNearestFigureCaption(blocks, {
      left: 60,
      top: 130,
      width: 460,
      height: 170,
    });
    expect(matchedCaption).toContain('Figure 1: Overview');
  });

  it('ignores smaller embedded diagram text blocks inside a vector figure when inferring cropRect', () => {
    const blocks: PdfLayoutBlock[] = [
      makeBlock(
        0,
        'Introduction paragraph describing semantic learning vs shortcutting in detail.',
        50,
        50,
        495,
        36,
        12,
      ),
      // Small 9pt vector diagram labels inside the figure (y=160..270) should NOT truncate the figure crop
      makeBlock(1, 'Standard ENV vs Perturbed ENV', 80, 180, 220, 14, 9),
      makeBlock(2, 'When Agent is Semantic Learning', 80, 240, 240, 14, 9),
      makeBlock(3, 'Figure 1: Overview of semantic learning vs shortcutting.', 50, 380, 495, 22, 10),
      makeBlock(
        4,
        'Following body paragraph explaining the experimental setup and evaluation metrics.',
        50,
        420,
        495,
        40,
        12,
      ),
    ];

    const [fig1] = detectFigureCandidates(blocks, 595, 842);
    expect(fig1.cropRect).not.toBeNull();
    // Crop must start right below the Intro paragraph (y~90), encompassing the diagram labels at y=180..240
    expect(fig1.cropRect!.top).toBeLessThan(120);
    expect(fig1.cropRect!.top + fig1.cropRect!.height).toBeGreaterThan(360);
  });
});
