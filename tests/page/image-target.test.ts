import { describe, expect, it } from 'vitest';
import {
  extractImageCaption,
  isEligibleContentImage,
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
});
