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

function clampCaption(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= MAX_CAPTION_CHARS) return cleaned;
  return `${cleaned.slice(0, MAX_CAPTION_CHARS).trimEnd()}…`;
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

  const rect = img.getBoundingClientRect();
  if (rect.width < MIN_IMAGE_CSS_WIDTH || rect.height < MIN_IMAGE_CSS_HEIGHT) return false;

  const ratio = Math.max(rect.width / rect.height, rect.height / rect.width);
  if (ratio > MAX_ASPECT_RATIO) return false;

  if (img.closest('nav, header, footer, [data-juxta-ui], [role="navigation"], [role="banner"], [aria-hidden="true"]')) {
    return false;
  }

  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const style = window.getComputedStyle(img);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity || '1') < 0.15) {
      return false;
    }
  }

  // Skip small-to-medium decorative avatars/logos while never blocking genuine large paper diagrams
  if (rect.width < 340 && rect.height < 340) {
    const meta = [img.className, img.id, img.alt].filter(Boolean).join(' ');
    if (DECORATIVE_HINT_RE.test(meta)) return false;
  }

  return true;
}

/** Find an eligible `<img>` directly under the pointer, including inside lightbox `<figure>` / `<picture>` wrappers. */
export function findImageUnderPointer(
  target: EventTarget | null,
  clientX: number,
  clientY: number,
): HTMLImageElement | null {
  if (!(target instanceof Element)) return null;
  if (target.closest('[data-juxta-ui]')) return null;

  if (target instanceof HTMLImageElement) {
    return isEligibleContentImage(target) ? target : null;
  }

  const wrapper = target.closest('figure, picture, a, .image-link, .captioned-image-container');
  if (!wrapper) return null;
  const imgs = wrapper.querySelectorAll('img');
  for (const img of imgs) {
    const rect = img.getBoundingClientRect();
    if (
      clientX >= rect.left &&
      clientX <= rect.right &&
      clientY >= rect.top &&
      clientY <= rect.bottom &&
      isEligibleContentImage(img)
    ) {
      return img;
    }
  }
  return null;
}

/** Extract the most informative caption / alt context for a webpage content image. */
export function extractImageCaption(img: HTMLImageElement): string {
  const figure = img.closest('figure');
  if (figure) {
    const figcaption = figure.querySelector('figcaption');
    const figText = (figcaption?.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (figText.length >= 4) return clampCaption(figText);
  }

  const describedBy = img.getAttribute('aria-describedby');
  if (describedBy) {
    const ids = describedBy.split(/\s+/).filter(Boolean);
    const parts = ids
      .map((id) => document.getElementById(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? '')
      .filter(Boolean);
    if (parts.length > 0) return clampCaption(parts.join(' '));
  }

  // Check immediate next sibling or parent's next sibling for figure captions (arXiv HTML / blogs)
  const siblingCandidates = [img.nextElementSibling, img.parentElement?.nextElementSibling];
  for (const sib of siblingCandidates) {
    if (!sib || sib.querySelector('img')) continue;
    const text = (sib.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!text || text.length > 900) continue;
    const cls = typeof sib.className === 'string' ? sib.className : '';
    if (CAPTION_PREFIX.test(text) || /caption|figdesc|ltx_caption/i.test(cls)) {
      return clampCaption(text);
    }
  }

  const alt = (img.alt || img.getAttribute('aria-label') || img.title || '').replace(/\s+/g, ' ').trim();
  if (alt.length >= 4 && !GENERIC_ALT_RE.test(alt)) {
    return clampCaption(alt);
  }

  return '';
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
