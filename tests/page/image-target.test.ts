import { describe, expect, it } from 'vitest';
import {
  computeSafeImageBadgePosition,
  extractImageCaption,
  findImageUnderPointer,
  getImageTargetCacheKey,
  isEligibleContentFigure,
  isEligibleContentImage,
  isEligibleContentSvg,
  serializeInlineSvgWithStyles,
} from '@/lib/page/image-target';

function mockImg(opts: {
  src?: string;
  width: number;
  height: number;
  naturalWidth?: number;
  naturalHeight?: number;
  alt?: string;
  className?: string;
}): HTMLImageElement {
  const img = document.createElement('img');
  img.src = opts.src ?? 'https://example.com/diagram.png';
  if (opts.alt) img.alt = opts.alt;
  if (opts.className) img.className = opts.className;
  Object.defineProperty(img, 'complete', { value: true, configurable: true });
  Object.defineProperty(img, 'naturalWidth', {
    value: opts.naturalWidth ?? opts.width,
    configurable: true,
  });
  Object.defineProperty(img, 'naturalHeight', {
    value: opts.naturalHeight ?? opts.height,
    configurable: true,
  });
  img.getBoundingClientRect = () =>
    ({
      left: 40,
      top: 80,
      right: 40 + opts.width,
      bottom: 80 + opts.height,
      width: opts.width,
      height: opts.height,
      x: 40,
      y: 80,
      toJSON: () => ({}),
    }) as DOMRect;
  return img;
}

describe('webpage content image eligibility & caption extraction', () => {
  it('accepts large content diagrams and filters out icons, banners, chrome, and decorative avatars', () => {
    document.body.innerHTML = '';

    const diagram = mockImg({ width: 640, height: 380, alt: 'Architecture overview' });
    document.body.appendChild(diagram);
    expect(isEligibleContentImage(diagram)).toBe(true);

    const smallIcon = mockImg({ width: 64, height: 64 });
    document.body.appendChild(smallIcon);
    expect(isEligibleContentImage(smallIcon)).toBe(false);

    const thinBanner = mockImg({ width: 1200, height: 170 });
    document.body.appendChild(thinBanner);
    expect(isEligibleContentImage(thinBanner)).toBe(false);

    const nav = document.createElement('nav');
    const navImg = mockImg({ width: 400, height: 220 });
    nav.appendChild(navImg);
    document.body.appendChild(nav);
    expect(isEligibleContentImage(navImg)).toBe(false);

    const avatar = mockImg({ width: 280, height: 280, className: 'author-avatar' });
    document.body.appendChild(avatar);
    expect(isEligibleContentImage(avatar)).toBe(false);
  });

  it('extracts figcaption first, then Figure sibling, then informative alt text', () => {
    document.body.innerHTML = '';

    const figure = document.createElement('figure');
    const figImg = mockImg({ width: 600, height: 360, alt: 'ignored fallback alt' });
    const figcaption = document.createElement('figcaption');
    figcaption.textContent = 'Figure 1: Comparison of standard vs perturbed environments.';
    figure.append(figImg, figcaption);
    document.body.appendChild(figure);
    expect(extractImageCaption(figImg)).toBe(
      'Figure 1: Comparison of standard vs perturbed environments.',
    );

    const box = document.createElement('div');
    const sibImg = mockImg({ width: 520, height: 320, alt: 'image.png' });
    const sibCap = document.createElement('p');
    sibCap.textContent = 'Fig. 2. Training loss curve across steps.';
    box.append(sibImg, sibCap);
    document.body.appendChild(box);
    expect(extractImageCaption(sibImg)).toBe('Fig. 2. Training loss curve across steps.');

    const genericAltImg = mockImg({ width: 520, height: 320, alt: 'screenshot.png' });
    document.body.appendChild(genericAltImg);
    expect(extractImageCaption(genericAltImg)).toBe('');

    const goodAltImg = mockImg({
      width: 520,
      height: 320,
      alt: 'Transformer encoder-decoder data flow',
    });
    document.body.appendChild(goodAltImg);
    expect(extractImageCaption(goodAltImg)).toBe('Transformer encoder-decoder data flow');
  });

  it('detects inline SVG diagrams, hybrid HTML+SVG figures, sibling figcaptions, and skips text transcripts', () => {
    document.body.innerHTML = '';

    const setRect = (el: Element, width: number, height: number) => {
      el.getBoundingClientRect = () =>
        ({
          left: 20,
          top: 40,
          right: 20 + width,
          bottom: 40 + height,
          width,
          height,
          x: 20,
          y: 40,
          toJSON: () => ({}),
        }) as DOMRect;
    };

    const svgNS = 'http://www.w3.org/2000/svg';
    const fig2 = document.createElement('figure');
    fig2.className = 'fig-host';
    setRect(fig2, 720, 380);
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 876 464');
    const txt = document.createElementNS(svgNS, 'text');
    txt.textContent = 'SFT mix';
    svg.appendChild(txt);
    setRect(svg, 700, 370);
    fig2.appendChild(svg);

    const sibFigCap = document.createElement('figcaption');
    sibFigCap.textContent = 'Figure 2. How alignment documents enter our SFT mix.';
    document.body.append(fig2, sibFigCap);

    expect(isEligibleContentSvg(svg)).toBe(true);
    expect(findImageUnderPointer(txt, 100, 100)).toBe(svg);
    expect(extractImageCaption(svg)).toBe('Figure 2. How alignment documents enter our SFT mix.');
    expect(getImageTargetCacheKey(svg, { width: 700, height: 370 })).toMatch(/^dom:svg::700x370::/);

    const serialized = serializeInlineSvgWithStyles(svg);
    expect(serialized).not.toBeNull();
    expect(serialized?.markup).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(serialized?.markup).toContain('SFT mix');

    // foreignObject SVGs bail out so caller uses visible capture fallback
    const foSvg = document.createElementNS(svgNS, 'svg');
    foSvg.setAttribute('viewBox', '0 0 400 260');
    foSvg.appendChild(document.createElementNS(svgNS, 'foreignObject'));
    setRect(foSvg, 400, 260);
    expect(serializeInlineSvgWithStyles(foSvg)).toBeNull();

    // Small UI icon SVG must be filtered out
    const iconSvg = document.createElementNS(svgNS, 'svg');
    iconSvg.appendChild(document.createElementNS(svgNS, 'path'));
    setRect(iconSvg, 18, 18);
    expect(isEligibleContentSvg(iconSvg)).toBe(false);

    // Hybrid HTML+SVG figure (e.g. Anthropic Fig 1 / 3 / 4) is eligible
    const hybridFig = document.createElement('figure');
    setRect(hybridFig, 720, 340);
    const label = document.createElement('div');
    label.textContent = 'Pipeline Stage';
    hybridFig.append(label, iconSvg.cloneNode(true));
    document.body.appendChild(hybridFig);
    expect(isEligibleContentFigure(hybridFig)).toBe(true);
    expect(findImageUnderPointer(label, 80, 80)).toBe(hybridFig);

    // Text-only transcript box (`tx-fig`) must NOT trigger image explain
    const txFig = document.createElement('figure');
    txFig.className = 'tx-fig';
    setRect(txFig, 680, 420);
    const txCard = document.createElement('div');
    txCard.className = 'tx-card';
    txCard.textContent = 'System: Operating rules...';
    txFig.append(txCard, iconSvg.cloneNode(true));
    document.body.appendChild(txFig);
    expect(isEligibleContentFigure(txFig)).toBe(false);
  });

  it('places the Explain badge away from [×] close buttons and shifts corners when obstacles exist', () => {
    document.body.innerHTML = '';

    const setBox = (el: Element, left: number, top: number, width: number, height: number) => {
      el.getBoundingClientRect = () =>
        ({
          left,
          top,
          right: left + width,
          bottom: top + height,
          width,
          height,
          x: left,
          y: top,
          toJSON: () => ({}),
        }) as DOMRect;
    };

    const viewport = { width: 1200, height: 800 };
    const badgeSize = { width: 68, height: 28 };

    // Lightbox modal with a top-right [×] close button overlaid on the image
    const modal = document.createElement('div');
    modal.setAttribute('role', 'dialog');
    setBox(modal, 0, 0, 1200, 800);

    const img = mockImg({ width: 800, height: 500, alt: 'Zoomed architecture figure' });
    setBox(img, 200, 100, 800, 500);

    const closeBtn = document.createElement('button');
    closeBtn.setAttribute('aria-label', 'Close preview');
    closeBtn.textContent = '×';
    setBox(closeBtn, 956, 108, 36, 36); // top-right of image

    modal.append(img, closeBtn);
    document.body.appendChild(modal);

    // Hovering directly on the [×] close button must NOT trigger the image badge
    expect(findImageUnderPointer(closeBtn, 970, 120)).toBeNull();
    // Hovering the image itself still resolves cleanly
    expect(findImageUnderPointer(img, 500, 300)).toBe(img);

    // Default placement anchors at bottom-left (200 + 12 = 212, 600 - 28 - 12 = 560), far from top-right [×]
    const pos1 = computeSafeImageBadgePosition(img, badgeSize, viewport);
    expect(pos1).toEqual({ left: 212, top: 560 });

    // Add a bottom-left control (e.g. zoom/play pill) -> badge automatically shifts to bottom-right
    const bottomLeftBtn = document.createElement('button');
    bottomLeftBtn.textContent = 'Zoom';
    setBox(bottomLeftBtn, 208, 554, 76, 34);
    modal.appendChild(bottomLeftBtn);

    const pos2 = computeSafeImageBadgePosition(img, badgeSize, viewport);
    expect(pos2).toEqual({ left: 920, top: 560 });

    // Add a bottom-right control too -> badge shifts cleanly to top-left (still never colliding with top-right [×]!)
    const bottomRightBtn = document.createElement('button');
    bottomRightBtn.textContent = '1/4';
    setBox(bottomRightBtn, 916, 554, 76, 34);
    modal.appendChild(bottomRightBtn);

    const pos3 = computeSafeImageBadgePosition(img, badgeSize, viewport);
    expect(pos3).toEqual({ left: 212, top: 112 });

    // Clickable `<a href="full.png"><img /></a>` wrapper must still allow image detection
    const linkWrap = document.createElement('a');
    linkWrap.href = 'https://example.com/full.png';
    const linkedImg = mockImg({ width: 500, height: 320, alt: 'Linked chart' });
    setBox(linkWrap, 60, 120, 500, 320);
    setBox(linkedImg, 60, 120, 500, 320);
    linkWrap.appendChild(linkedImg);
    document.body.appendChild(linkWrap);
    expect(findImageUnderPointer(linkWrap, 200, 220)).toBe(linkedImg);
  });
});
