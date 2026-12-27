import { CAPTION_PREFIX } from '@/lib/pdf/layout';

export const MIN_IMAGE_CSS_WIDTH = 260;
export const MIN_IMAGE_CSS_HEIGHT = 160;
export const MIN_IMAGE_NATURAL_WIDTH = 200;
export const MIN_IMAGE_NATURAL_HEIGHT = 120;
const MAX_ASPECT_RATIO = 6;
const MAX_CAPTION_CHARS = 600;
const MAX_CAPTURE_SIDE = 1536;

const DECORATIVE_HINT_RE =
  /(?:^|[-_/\s])(avatar|profile[-_]?pic|user[-_]?icon|emoji|favicon|sprite|badge|logo|icon)(?:$|[-_/\s.])/i;
const GENERIC_ALT_RE = /^(?:image|img|photo|picture|pic|figure|untitled|screenshot|[\w-]+\.(?:png|jpe?g|webp|gif|svg))$/i;
const CLOSE_CONTROL_HINT_RE =
  /(?:^|[-_/\s])(close(?!-?up)|dismiss|cancel|exit|quit|btn[-_]?close|icon[-_]?close|modal[-_]?close|dialog[-_]?close|lightbox[-_]?close|viewer[-_]?close)(?:$|[-_/\s])/i;
const CLOSE_LABEL_RE = /^(?:close|dismiss|cancel|exit|关闭|取消|退出|收起)\b|(?:close|关闭)\s*(?:modal|dialog|window|preview|image|viewer|panel|tab|弹窗|窗口|大图|预览)?$/i;
const CLOSE_GLYPH_RE = /^[×✕✖✗✘xX]$/;
const MODAL_CONTAINER_SELECTOR =
  'dialog, [role="dialog"], [aria-modal="true"], [class*="modal" i], [class*="lightbox" i], [class*="viewer" i], [class*="overlay" i], [class*="preview" i], [class*="popup" i], [class*="drawer" i]';
const OVERLAY_CONTROL_SELECTOR =
  'button, [role="button"], input, select, textarea, summary, [data-juxta-hook], #juxta-floating-root, a[href], [aria-label], [title], [class*="close" i]';
const SVG_NS = 'http://www.w3.org/2000/svg';
const CHROME_EXCLUSION_SELECTOR =
  'nav, header, footer, [data-juxta-ui], [role="navigation"], [role="banner"], [aria-hidden="true"]';
const SVG_GEOMETRY_SELECTOR =
  'path, rect, circle, ellipse, polygon, polyline, line, text, image, foreignObject, use';
const SVG_COPY_STYLE_PROPS = [
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'opacity',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-anchor',
  'dominant-baseline',
  'letter-spacing',
  'color',
  'display',
  'visibility',
] as const;

export type ExplainableImageTarget = HTMLImageElement | SVGSVGElement | HTMLElement;

function isVisiblyRenderedBox(el: Element): { ok: boolean; rect: DOMRect } | null {
  if (!el.isConnected) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width < MIN_IMAGE_CSS_WIDTH || rect.height < MIN_IMAGE_CSS_HEIGHT) return null;
  const ratio = Math.max(rect.width / rect.height, rect.height / rect.width);
  if (ratio > MAX_ASPECT_RATIO) return null;
  if (el.closest(CHROME_EXCLUSION_SELECTOR)) return null;

  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity || '1') < 0.15) {
      return null;
    }
  }
  return { ok: true, rect };
}

function clampCaption(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= MAX_CAPTION_CHARS) return cleaned;
  return `${cleaned.slice(0, MAX_CAPTION_CHARS).trimEnd()}…`;
}

function shortContentHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Determine whether a webpage `<img>` is a substantive content figure/diagram worthy of a hover
 * "Explain" badge, filtering out navigation chrome, avatars, icons, and thin decorative banners.
 */
export function isEligibleContentImage(img: HTMLImageElement): boolean {
  if (!img.isConnected) return false;
  const src = (img.currentSrc || img.src || '').trim();
  if (!src) return false;
  if (!img.complete) return false;

  // Natural dimensions (allow SVGs with 0 intrinsic dims if rendered large enough)
  const isSvg = /\.svg(?:[?#]|$)/i.test(src) || src.startsWith('data:image/svg+xml');
  if (!isSvg && (img.naturalWidth < MIN_IMAGE_NATURAL_WIDTH || img.naturalHeight < MIN_IMAGE_NATURAL_HEIGHT)) {
    return false;
  }

  const box = isVisiblyRenderedBox(img);
  if (!box) return false;
  const { rect } = box;

  // Skip small-to-medium decorative avatars/logos while never blocking genuine large paper diagrams
  if (rect.width < 340 && rect.height < 340) {
    const meta = [img.className, img.id, img.alt].filter(Boolean).join(' ');
    if (DECORATIVE_HINT_RE.test(meta)) return false;
  }

  return true;
}

/**
 * Determine whether an inline `<svg>` is a substantive diagram/chart (not a UI icon or hidden mobile variant).
 */
export function isEligibleContentSvg(svg: SVGSVGElement): boolean {
  if (!isVisiblyRenderedBox(svg)) return false;
  if (!svg.querySelector(SVG_GEOMETRY_SELECTOR)) return false;
  const cls = typeof svg.getAttribute('class') === 'string' ? svg.getAttribute('class') ?? '' : '';
  const meta = [cls, svg.id, svg.getAttribute('aria-label') ?? ''].filter(Boolean).join(' ');
  const rect = svg.getBoundingClientRect();
  if (rect.width < 340 && rect.height < 340 && DECORATIVE_HINT_RE.test(meta)) {
    return false;
  }
  return true;
}

/**
 * Determine whether a `<figure>` container is a hybrid HTML+SVG/Canvas diagram (e.g. Anthropic / Distill charts)
 * while excluding pure text transcripts or quote boxes.
 */
export function isEligibleContentFigure(fig: HTMLElement): boolean {
  if (fig.tagName.toUpperCase() !== 'FIGURE') return false;
  if (!isVisiblyRenderedBox(fig)) return false;
  if (fig.querySelector('img')) {
    // Only treat as hybrid if no eligible <img> handles it separately; otherwise let the img path win.
    const imgs = fig.querySelectorAll('img');
    for (const img of imgs) {
      if (isEligibleContentImage(img)) return false;
    }
  }
  const hasVisualGraphic = Boolean(fig.querySelector('svg, canvas'));
  if (!hasVisualGraphic) return false;
  // Avoid triggering figure explain on text-heavy transcript containers that only contain tiny UI icons.
  if (fig.classList.contains('tx-fig') || fig.querySelector('.tx-card')) return false;
  return true;
}

function isPointInElement(el: Element, x: number, y: number): boolean {
  const rect = el.getBoundingClientRect();
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

interface BoxRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function boxesOverlap(a: BoxRect, b: BoxRect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function expandBox(b: BoxRect, pad: number): BoxRect {
  return {
    left: b.left - pad,
    top: b.top - pad,
    right: b.right + pad,
    bottom: b.bottom + pad,
  };
}

export function isCloseLikeControl(el: Element): boolean {
  const r = el.getBoundingClientRect();
  if (r.width > 140 || r.height > 96) return false;

  const cls = typeof el.getAttribute('class') === 'string' ? (el.getAttribute('class') ?? '') : '';
  const id = el.id || '';
  const testId = el.getAttribute('data-testid') ?? el.getAttribute('data-action') ?? '';
  if (CLOSE_CONTROL_HINT_RE.test(`${cls} ${id} ${testId}`)) return true;

  const label = `${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('title') ?? ''}`.trim();
  if (label && CLOSE_LABEL_RE.test(label)) return true;

  const tag = el.tagName.toUpperCase();
  if (tag === 'BUTTON' || tag === 'A' || el.getAttribute('role') === 'button') {
    const txt = (el.textContent ?? '').trim();
    if (txt && CLOSE_GLYPH_RE.test(txt)) return true;
  }
  return false;
}

function containsEligibleGraphic(container: Element): boolean {
  if (container instanceof HTMLImageElement) return isEligibleContentImage(container);
  if (container instanceof SVGSVGElement) return isEligibleContentSvg(container);
  if (container instanceof HTMLElement && container.tagName.toUpperCase() === 'FIGURE') {
    if (isEligibleContentFigure(container)) return true;
  }
  for (const img of container.querySelectorAll('img')) {
    if (isEligibleContentImage(img)) return true;
  }
  for (const svg of container.querySelectorAll('svg')) {
    if (svg instanceof SVGSVGElement && isEligibleContentSvg(svg)) return true;
  }
  return false;
}

/**
 * Returns true if the hovered DOM node belongs to an overlaid interactive button / close `[×]` control
 * (excluding `<a href="full.png"><img /></a>` wrappers that contain the image itself).
 */
export function isPointerOnOverlayControl(target: Element): boolean {
  if (target.closest('[data-juxta-ui], [data-juxta-hook], #juxta-floating-root')) return true;
  const ctrl = target.closest(
    'button, [role="button"], input, select, textarea, summary, a[href], [aria-label], [title], [class*="close" i]',
  );
  if (!ctrl) return false;
  if (containsEligibleGraphic(ctrl)) return false;

  const tag = ctrl.tagName.toUpperCase();
  if (
    tag === 'BUTTON' ||
    tag === 'INPUT' ||
    tag === 'SELECT' ||
    tag === 'TEXTAREA' ||
    tag === 'SUMMARY' ||
    ctrl.getAttribute('role') === 'button'
  ) {
    return true;
  }
  if (isCloseLikeControl(ctrl)) return true;

  if (tag === 'A') {
    // Allow diagram stage anchors inside hybrid `<figure>` (e.g. Anthropic Fig 1), block compact overlay links
    if (ctrl.closest('figure') && !isCloseLikeControl(ctrl)) return false;
    return true;
  }
  return false;
}

function isElementVisiblyShown(el: Element): BoxRect | null {
  if (!el.isConnected) return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const st = window.getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity || '1') < 0.08) {
      return null;
    }
  }
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
}

function detectStickyTopBarBottom(
  target: Element,
  viewport: { width: number; height: number },
  ignoreHost?: Element | null,
): number {
  let safeTop = 8;
  if (typeof document === 'undefined' || typeof document.elementsFromPoint !== 'function') {
    return safeTop;
  }
  try {
    const probeX = Math.round(Math.min(Math.max(viewport.width * 0.5, 24), viewport.width - 24));
    const hits = document.elementsFromPoint(probeX, 16);
    for (const hit of hits) {
      if (hit === target || hit.contains(target) || target.contains(hit)) break;
      if (ignoreHost && (hit === ignoreHost || ignoreHost.contains(hit))) continue;
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        const st = window.getComputedStyle(hit);
        if (st.position === 'fixed' || st.position === 'sticky') {
          const r = hit.getBoundingClientRect();
          if (r.top <= 8 && r.height >= 28 && r.height <= 120 && r.width >= viewport.width * 0.45) {
            safeTop = Math.max(safeTop, Math.round(r.bottom) + 8);
          }
        }
      }
    }
  } catch {
    // ignore in non-browser DOM mocks
  }
  return safeTop;
}

/**
 * Compute an obstacle-free `(left, top)` viewport position for the `✦ 读图` badge:
 * 1. Anchors to `bottom-left` by default so top-right / top-left `[×]` modal, window, and card
 *    close buttons (including hover-mounted or Shadow DOM close buttons) are naturally avoided.
 * 2. Scans nearby `[×]` / interactive controls and runs `elementsFromPoint` hit-testing, shifting
 *    cleanly across `bottom-left -> bottom-right -> top-left -> shifted insets -> top-right`.
 * 3. Returns `null` when the visible slice of the figure is too small or completely covered by controls.
 */
export function computeSafeImageBadgePosition(
  target: Element,
  badgeSize: { width: number; height: number },
  viewport: { width: number; height: number },
  ignoreHost?: Element | null,
): { left: number; top: number } | null {
  const rect = target.getBoundingClientRect();
  if (
    rect.bottom <= 0 ||
    rect.top >= viewport.height ||
    rect.right <= 0 ||
    rect.left >= viewport.width
  ) {
    return null;
  }

  const safeTop = detectStickyTopBarBottom(target, viewport, ignoreHost);
  const visLeft = Math.max(rect.left, 8);
  const visTop = Math.max(rect.top, safeTop);
  const visRight = Math.min(rect.right, viewport.width - 8);
  const visBottom = Math.min(rect.bottom, viewport.height - 8);

  const visW = visRight - visLeft;
  const visH = visBottom - visTop;
  if (visW < badgeSize.width + 20 || visH < badgeSize.height + 20) {
    return null;
  }

  const imageSearchZone = expandBox(
    { left: visLeft, top: visTop, right: visRight, bottom: visBottom },
    24,
  );
  const obstacles: BoxRect[] = [];

  const modalScope = target.closest(MODAL_CONTAINER_SELECTOR);
  const localScope =
    modalScope ?? target.parentElement?.parentElement ?? target.parentElement ?? document.body;
  const scopes = new Set<Element>([localScope]);
  if (document.body) scopes.add(document.body);

  const seenControls = new Set<Element>();
  for (const scope of scopes) {
    const isBodyScope = scope === document.body && localScope !== document.body;
    const selector = isBodyScope
      ? '#juxta-floating-root, [data-juxta-hook], [aria-label*="close" i], [aria-label*="关闭"], [title*="close" i], [title*="关闭"], [class*="close" i], dialog button, [role="dialog"] button'
      : OVERLAY_CONTROL_SELECTOR;
    let nodes: NodeListOf<Element>;
    try {
      nodes = scope.querySelectorAll(selector);
    } catch {
      continue;
    }

    for (const ctrl of nodes) {
      if (seenControls.has(ctrl)) continue;
      seenControls.add(ctrl);
      if (ctrl === target) continue;
      if (ignoreHost && (ctrl === ignoreHost || ignoreHost.contains(ctrl))) continue;
      if (ctrl.contains(target)) continue;

      const closeLike = isCloseLikeControl(ctrl);
      const isJuxtaUi =
        ctrl.id === 'juxta-floating-root' || ctrl.hasAttribute('data-juxta-hook');

      if (target.contains(ctrl)) {
        const tag = ctrl.tagName.toUpperCase();
        const isBtn = tag === 'BUTTON' || ctrl.getAttribute('role') === 'button';
        if (!isBtn && !closeLike && !isJuxtaUi) continue;
      } else {
        const tag = ctrl.tagName.toUpperCase();
        const isInteractive =
          tag === 'BUTTON' ||
          tag === 'INPUT' ||
          tag === 'SELECT' ||
          tag === 'SUMMARY' ||
          ctrl.getAttribute('role') === 'button' ||
          tag === 'A';
        if (!isInteractive && !closeLike && !isJuxtaUi) continue;
      }

      const box = isElementVisiblyShown(ctrl);
      if (!box) continue;
      const w = box.right - box.left;
      const h = box.bottom - box.top;
      if (!isJuxtaUi && (w > 240 || h > 120)) continue;
      if (!boxesOverlap(box, imageSearchZone)) continue;

      obstacles.push(expandBox(box, closeLike ? 18 : 10));
    }
  }

  // Reserve viewport top-right close zone whenever inside a modal/lightbox or near-fullscreen view
  const isNearFullscreen =
    rect.width >= viewport.width * 0.72 && rect.height >= viewport.height * 0.65;
  if (modalScope || isNearFullscreen) {
    obstacles.push({
      left: viewport.width - 96,
      top: 0,
      right: viewport.width,
      bottom: 84,
    });
  }

  const hitsLiveOverlayControl = (cand: BoxRect): boolean => {
    if (typeof document === 'undefined' || typeof document.elementsFromPoint !== 'function') {
      return false;
    }
    const midY = Math.round((cand.top + cand.bottom) / 2);
    const sampleXs = [
      Math.round(cand.left + 8),
      Math.round((cand.left + cand.right) / 2),
      Math.round(cand.right - 8),
    ];
    for (const sx of sampleXs) {
      let stack: Element[];
      try {
        stack = document.elementsFromPoint(sx, midY);
      } catch {
        return false;
      }
      for (const el of stack) {
        if (el === target || target.contains(el)) break;
        if (el.contains(target)) continue;
        if (ignoreHost && (el === ignoreHost || ignoreHost.contains(el))) continue;
        if (isPointerOnOverlayControl(el) || isCloseLikeControl(el)) {
          return true;
        }
      }
    }
    return false;
  };

  const inset = 12;
  const W = badgeSize.width;
  const H = badgeSize.height;
  const leftEdge = visLeft + inset;
  const rightEdge = visRight - W - inset;
  const topEdge = visTop + inset;
  const bottomEdge = visBottom - H - inset;

  const candidates: Array<{ left: number; top: number }> = [
    { left: leftEdge, top: bottomEdge }, // 1. bottom-left (primary: away from all [×] close buttons)
    { left: rightEdge, top: bottomEdge }, // 2. bottom-right
    { left: leftEdge, top: topEdge }, // 3. top-left
  ];
  if (visW >= W + 96) {
    candidates.push({ left: leftEdge + 56, top: bottomEdge }); // 4. bottom-left shifted past corner icon
    candidates.push({ left: leftEdge + 56, top: topEdge }); // 5. top-left shifted past [×]/[←] icon
  }
  candidates.push({ left: rightEdge, top: topEdge }); // 6. top-right (last resort only if obstacle-free)

  for (const pos of candidates) {
    if (
      pos.left < visLeft + 4 ||
      pos.left + W > visRight - 4 ||
      pos.top < visTop + 4 ||
      pos.top + H > visBottom - 4
    ) {
      continue;
    }
    const candBox: BoxRect = {
      left: pos.left,
      top: pos.top,
      right: pos.left + W,
      bottom: pos.top + H,
    };
    if (obstacles.some((obs) => boxesOverlap(candBox, obs))) continue;
    if (hitsLiveOverlayControl(candBox)) continue;
    return { left: Math.round(pos.left), top: Math.round(pos.top) };
  }

  return null;
}

/**
 * Find an eligible `<img>`, inline `<svg>`, or hybrid HTML+SVG `<figure>` directly under the pointer.
 */
export function findImageUnderPointer(
  target: EventTarget | null,
  clientX: number,
  clientY: number,
): ExplainableImageTarget | null {
  if (!(target instanceof Element)) return null;
  if (target.closest('[data-juxta-ui]')) return null;
  if (isPointerOnOverlayControl(target)) return null;

  if (target instanceof HTMLImageElement) {
    return isEligibleContentImage(target) ? target : null;
  }

  // Inline SVG (walk up in case of nested `<svg>` elements inside diagrams)
  let svgCandidate: Element | null = target.closest('svg');
  while (svgCandidate instanceof SVGSVGElement) {
    if (isEligibleContentSvg(svgCandidate)) return svgCandidate;
    svgCandidate = svgCandidate.parentElement?.closest('svg') ?? null;
  }

  const wrapper = target.closest('figure, picture, a, .image-link, .captioned-image-container');
  if (!wrapper) return null;
  const imgs = wrapper.querySelectorAll('img');
  for (const img of imgs) {
    if (isPointInElement(img, clientX, clientY) && isEligibleContentImage(img)) {
      return img;
    }
  }

  const svgs = wrapper.querySelectorAll('svg');
  for (const svg of svgs) {
    if (
      svg instanceof SVGSVGElement &&
      isPointInElement(svg, clientX, clientY) &&
      isEligibleContentSvg(svg)
    ) {
      return svg;
    }
  }

  if (wrapper instanceof HTMLElement && wrapper.tagName.toUpperCase() === 'FIGURE') {
    if (isEligibleContentFigure(wrapper)) return wrapper;
  }
  return null;
}

/** Stable cache key for `<img>`, inline `<svg>`, and hybrid `<figure>` targets. */
export function getImageTargetCacheKey(
  target: Element,
  rect: { width: number; height: number },
): string {
  if (target instanceof HTMLImageElement) {
    const src = (target.currentSrc || target.src || '').trim();
    if (src.startsWith('data:')) {
      return `data:${src.length}:${src.slice(0, 64)}`;
    }
    return `${src}::${Math.round(rect.width)}x${Math.round(rect.height)}`;
  }
  const tag = target.tagName.toLowerCase();
  const signature = `${(target.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 1200)}|${target.querySelectorAll('*').length}`;
  return `dom:${tag}::${Math.round(rect.width)}x${Math.round(rect.height)}::${shortContentHash(signature)}`;
}

/** Extract the most informative caption / alt context for a webpage content image, SVG, or figure. */
export function extractImageCaption(target: Element): string {
  const figure =
    target.tagName.toUpperCase() === 'FIGURE' ? target : target.closest('figure');
  if (figure) {
    const figcaption = figure.querySelector('figcaption');
    const figText = (figcaption?.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (figText.length >= 4) return clampCaption(figText);

    // Some research blogs (e.g. Anthropic Alignment / Distill layouts) place `<figcaption>` right after `</figure>`.
    const figNext = figure.nextElementSibling;
    if (figNext) {
      const nextTag = figNext.tagName.toUpperCase();
      const nextText = (figNext.textContent ?? '').replace(/\s+/g, ' ').trim();
      const nextCls = typeof figNext.className === 'string' ? figNext.className : '';
      if (
        nextText.length >= 4 &&
        nextText.length <= 1200 &&
        (nextTag === 'FIGCAPTION' ||
          CAPTION_PREFIX.test(nextText) ||
          /caption|figdesc|ltx_caption/i.test(nextCls))
      ) {
        return clampCaption(nextText);
      }
    }
  }

  const describedBy = target.getAttribute('aria-describedby');
  if (describedBy) {
    const ids = describedBy.split(/\s+/).filter(Boolean);
    const parts = ids
      .map((id) => document.getElementById(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? '')
      .filter(Boolean);
    if (parts.length > 0) return clampCaption(parts.join(' '));
  }

  // Check immediate next sibling or parent's next sibling for figure captions (arXiv HTML / blogs)
  const siblingCandidates = [target.nextElementSibling, target.parentElement?.nextElementSibling];
  for (const sib of siblingCandidates) {
    if (!sib || sib.querySelector('img')) continue;
    const text = (sib.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!text || text.length > 900) continue;
    const cls = typeof sib.className === 'string' ? sib.className : '';
    if (CAPTION_PREFIX.test(text) || /caption|figdesc|ltx_caption/i.test(cls)) {
      return clampCaption(text);
    }
  }

  if (target instanceof HTMLImageElement) {
    const alt = (target.alt || target.getAttribute('aria-label') || target.title || '').replace(/\s+/g, ' ').trim();
    if (alt.length >= 4 && !GENERIC_ALT_RE.test(alt)) {
      return clampCaption(alt);
    }
  }

  const ariaLabel = (
    target.getAttribute('aria-label') ||
    target.closest('[role="group"][aria-label]')?.getAttribute('aria-label') ||
    ''
  )
    .replace(/\s+/g, ' ')
    .trim();
  if (ariaLabel.length >= 4 && !GENERIC_ALT_RE.test(ariaLabel)) {
    return clampCaption(ariaLabel);
  }

  return '';
}

/**
 * Clone an inline `<svg>`, inline key computed styles (so external CSS classes like `.dt-m` survive
 * standalone SVG serialization), and return its serialized XML markup. Returns `null` if the SVG
 * contains `<foreignObject>` (which taints Canvas in Chromium) so callers fall back to visible capture.
 */
export function serializeInlineSvgWithStyles(
  svg: SVGSVGElement,
  maxSide = MAX_CAPTURE_SIDE,
): { markup: string; width: number; height: number } | null {
  if (svg.querySelector('foreignObject')) return null;

  const rect = svg.getBoundingClientRect();
  const vb = svg.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
  const vbW = vb && vb.length === 4 && vb[2] > 0 ? vb[2] : 0;
  const vbH = vb && vb.length === 4 && vb[3] > 0 ? vb[3] : 0;
  const baseW = rect.width || vbW;
  const baseH = rect.height || vbH;
  if (baseW < 32 || baseH < 32) return null;

  const longest = Math.max(baseW, baseH);
  const ratio = longest > maxSide ? maxSide / longest : 1;
  const width = Math.max(1, Math.round(baseW * ratio));
  const height = Math.max(1, Math.round(baseH * ratio));

  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', SVG_NS);
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  if (!clone.getAttribute('viewBox') && baseW > 0 && baseH > 0) {
    clone.setAttribute('viewBox', `0 0 ${baseW} ${baseH}`);
  }

  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const srcNodes = [svg, ...Array.from(svg.querySelectorAll('*'))];
    const cloneNodes = [clone, ...Array.from(clone.querySelectorAll('*'))];
    const count = Math.min(srcNodes.length, cloneNodes.length);
    for (let i = 0; i < count; i++) {
      const srcEl = srcNodes[i];
      const dstEl = cloneNodes[i];
      if (!(dstEl instanceof SVGElement) && !(dstEl instanceof HTMLElement)) continue;
      const computed = window.getComputedStyle(srcEl);
      for (const prop of SVG_COPY_STYLE_PROPS) {
        const val = computed.getPropertyValue(prop);
        if (!val) continue;
        if (prop === 'display' && val === 'none') {
          dstEl.style.setProperty('display', 'none');
          break;
        }
        if (prop === 'visibility' && val === 'hidden') {
          dstEl.style.setProperty('visibility', 'hidden');
          continue;
        }
        if (prop === 'opacity' && val === '1') continue;
        if (prop === 'stroke-dasharray' && val === 'none') continue;
        if (prop === 'stroke' && val === 'none') {
          dstEl.style.setProperty('stroke', 'none');
          continue;
        }
        if (prop === 'fill' && val === 'none') {
          dstEl.style.setProperty('fill', 'none');
          continue;
        }
        dstEl.style.setProperty(prop, val);
      }
    }
  }

  const serializer = new XMLSerializer();
  return { markup: serializer.serializeToString(clone), width, height };
}

function utf8ToBase64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/**
 * Rasterize a standalone inline `<svg>` onto a bounded white-background canvas as a compact JPEG.
 * Uses a `data:image/svg+xml;base64,...` URL (instead of `blob:`) so pages with strict CSP
 * (`img-src 'self' data:`) still allow local rasterization. Returns `null` when unsupported,
 * containing `<foreignObject>`, or failing image decode/canvas export.
 */
export async function tryCaptureSvgDataUrl(
  svg: SVGSVGElement,
  maxSide = MAX_CAPTURE_SIDE,
): Promise<string | null> {
  if (typeof XMLSerializer === 'undefined' || typeof btoa !== 'function') return null;
  const serialized = serializeInlineSvgWithStyles(svg, maxSide);
  if (!serialized) return null;

  const dataUrl = `data:image/svg+xml;base64,${utf8ToBase64(serialized.markup)}`;
  try {
    const img = new Image();
    const loaded = await new Promise<boolean>((resolve) => {
      const timer = window.setTimeout(() => resolve(false), 5000);
      img.onload = () => {
        window.clearTimeout(timer);
        resolve(true);
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        resolve(false);
      };
      img.src = dataUrl;
    });
    if (!loaded) return null;

    const canvas = document.createElement('canvas');
    canvas.width = serialized.width;
    canvas.height = serialized.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, serialized.width, serialized.height);
    ctx.drawImage(img, 0, 0, serialized.width, serialized.height);
    return canvas.toDataURL('image/jpeg', 0.86);
  } catch {
    return null;
  }
}

/**
 * Attempt to rasterize a same-origin / CORS-enabled / data: / blob: / SVG `<img>` onto a bounded
 * offscreen canvas as a compact JPEG data URL. Returns `null` if the canvas is tainted by CORS so
 * the caller can cleanly delegate fetching `img.currentSrc` to the MV3 background worker.
 */
export function tryCaptureImageDataUrl(
  img: HTMLImageElement,
  maxSide = MAX_CAPTURE_SIDE,
): string | null {
  try {
    const rect = img.getBoundingClientRect();
    const srcW = img.naturalWidth || Math.round(rect.width);
    const srcH = img.naturalHeight || Math.round(rect.height);
    if (srcW < 32 || srcH < 32) return null;

    const longest = Math.max(srcW, srcH);
    const ratio = longest > maxSide ? maxSide / longest : 1;
    const w = Math.max(1, Math.round(srcW * ratio));
    const h = Math.max(1, Math.round(srcH * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.86);
  } catch {
    // Expected SecurityError on cross-origin images without CORS headers
    return null;
  }
}

/**
 * L2 in-page fetch fallback for `blob:` URLs, same-origin authenticated attachments, or
 * CORS-enabled CDNs whose `<img>` omitted `crossorigin="anonymous"` (so L1 canvas was tainted).
 * Runs inside the webpage tab, so Chrome automatically sends the genuine page `Referer` header.
 */
export async function tryFetchImageDataUrlInPage(
  rawSrc: string,
  maxSide = MAX_CAPTURE_SIDE,
): Promise<string | null> {
  const src = rawSrc.trim();
  if (!src || src.startsWith('data:')) return null;
  if (typeof fetch !== 'function' || typeof createImageBitmap !== 'function') return null;

  const attempt = async (init: RequestInit): Promise<Blob | null> => {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(src, { ...init, signal: controller.signal });
        if (!res.ok) return null;
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (ct.startsWith('text/') || ct.includes('json') || ct.includes('html')) return null;
        const blob = await res.blob();
        if (blob.size < 32 || blob.size > 10 * 1024 * 1024) return null;
        return blob;
      } finally {
        window.clearTimeout(timer);
      }
    } catch {
      return null;
    }
  };

  let blob: Blob | null = null;
  if (src.startsWith('blob:')) {
    blob = await attempt({});
  } else {
    let sameOrigin = false;
    try {
      sameOrigin = new URL(src, window.location.href).origin === window.location.origin;
    } catch {
      return null;
    }
    blob = await attempt({ mode: 'cors', credentials: 'include' });
    if (!blob && !sameOrigin) {
      // Wildcard ACAO (`*`) rejects `credentials: 'include'`; retry with `omit` (still sends real Referer!).
      blob = await attempt({ mode: 'cors', credentials: 'omit' });
    }
  }
  if (!blob) return null;

  try {
    const bitmap = await createImageBitmap(blob);
    try {
      const srcW = bitmap.width;
      const srcH = bitmap.height;
      if (srcW < 32 || srcH < 32) return null;
      const longest = Math.max(srcW, srcH);
      const ratio = longest > maxSide ? maxSide / longest : 1;
      const w = Math.max(1, Math.round(srcW * ratio));
      const h = Math.max(1, Math.round(srcH * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(bitmap, 0, 0, w, h);
      return canvas.toDataURL('image/jpeg', 0.86);
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  }
}
