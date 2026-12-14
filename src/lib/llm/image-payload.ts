/**
 * Validation, SSRF-safe remote fetch, optional service-worker downscaling, and base64 encoding
 * for multimodal image payloads sent to vision LLMs.
 */
import { SafeUserError } from '@/lib/http';
import { t } from '@/lib/i18n';
import type { ImageMimeType } from '@/lib/llm/protocols';
import { parseHttpUrl } from '@/lib/llm/transport';

export const MAX_IMAGE_DATA_URL_BASE64_CHARS = 6_000_000;
export const MAX_REMOTE_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGE_LONG_EDGE = 1536;

export interface ParsedImagePayload {
  mimeType: ImageMimeType;
  data: string;
}

const DATA_URL_RE = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i;

export function parseImageDataUrl(raw: string): ParsedImagePayload {
  const match = DATA_URL_RE.exec(raw.trim());
  if (!match) {
    throw new SafeUserError(t('error.image.invalid'));
  }
  const mimeType = match[1].toLowerCase() as ImageMimeType;
  const data = match[2].replace(/\s+/g, '');
  if (!data) {
    throw new SafeUserError(t('error.image.invalid'));
  }
  if (data.length > MAX_IMAGE_DATA_URL_BASE64_CHARS) {
    throw new SafeUserError(t('error.image.tooLarge'));
  }
  return { mimeType, data };
}

export function detectImageMimeType(
  bytes: Uint8Array,
  contentTypeHeader?: string | null,
): ImageMimeType | null {
  // Magic-byte sniffing first (reliable even when CDNs return application/octet-stream)
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'image/gif';
  }

  const ct = (contentTypeHeader ?? '').split(';')[0].trim().toLowerCase();
  if (ct === 'image/jpeg' || ct === 'image/jpg') return 'image/jpeg';
  if (ct === 'image/png') return 'image/png';
  if (ct === 'image/webp') return 'image/webp';
  if (ct === 'image/gif') return 'image/gif';
  return null;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

async function readBoundedBytes(response: Response, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(response.headers.get('content-length') || 0);
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel?.().catch(() => {});
    throw new SafeUserError(t('error.image.tooLarge'));
  }

  if (!response.body) {
    const buf = new Uint8Array(await response.arrayBuffer());
    if (buf.byteLength > maxBytes) throw new SafeUserError(t('error.image.tooLarge'));
    return buf;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new SafeUserError(t('error.image.tooLarge'));
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

async function maybeDownscaleInWorker(
  bytes: Uint8Array,
  mimeType: ImageMimeType,
): Promise<{ bytes: Uint8Array; mimeType: ImageMimeType }> {
  if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas === 'undefined') {
    return { bytes, mimeType };
  }
  try {
    const blobBytes = new Uint8Array(bytes.byteLength);
    blobBytes.set(bytes);
    const blob = new Blob([blobBytes], { type: mimeType });
    const bitmap = await createImageBitmap(blob);
    try {
      const maxDim = Math.max(bitmap.width, bitmap.height);
      const needsResize = maxDim > MAX_IMAGE_LONG_EDGE;
      const needsShrink = bytes.byteLength > 1_800_000;
      if (!needsResize && !needsShrink) {
        return { bytes, mimeType };
      }

      const ratio = needsResize ? MAX_IMAGE_LONG_EDGE / maxDim : 1;
      const w = Math.max(1, Math.round(bitmap.width * ratio));
      const h = Math.max(1, Math.round(bitmap.height * ratio));
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d');
      if (!ctx) return { bytes, mimeType };
      // Fill white background before drawing so transparent PNG diagrams remain legible in JPEG
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(bitmap, 0, 0, w, h);
      const outBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
      const outBytes = new Uint8Array(await outBlob.arrayBuffer());
      return { bytes: outBytes, mimeType: 'image/jpeg' };
    } finally {
      bitmap.close();
    }
  } catch {
    return { bytes, mimeType };
  }
}

export interface FetchRemoteImageOptions {
  credentials?: 'omit' | 'include';
  fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>;
}

function looksLikeTextOrHtmlPayload(bytes: Uint8Array, contentTypeHeader?: string | null): boolean {
  const ct = (contentTypeHeader ?? '').split(';')[0].trim().toLowerCase();
  if (
    ct.startsWith('text/') ||
    ct === 'application/json' ||
    ct === 'application/javascript' ||
    ct === 'application/xhtml+xml'
  ) {
    return true;
  }
  const head = new TextDecoder('utf-8', { fatal: false })
    .decode(bytes.subarray(0, Math.min(bytes.length, 64)))
    .trimStart()
    .toLowerCase();
  return head.startsWith('<!doctype') || head.startsWith('<html') || head.startsWith('<?xml');
}

async function transcodeDecodableImageToJpeg(
  bytes: Uint8Array,
  contentTypeHeader?: string | null,
): Promise<{ bytes: Uint8Array; mimeType: ImageMimeType } | null> {
  if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas === 'undefined') {
    return null;
  }
  if (looksLikeTextOrHtmlPayload(bytes, contentTypeHeader)) return null;
  try {
    const ct = (contentTypeHeader ?? '').split(';')[0].trim().toLowerCase();
    const blobBytes = new Uint8Array(bytes.byteLength);
    blobBytes.set(bytes);
    const blob = new Blob([blobBytes], { type: ct || 'application/octet-stream' });
    const bitmap = await createImageBitmap(blob);
    try {
      const maxDim = Math.max(bitmap.width, bitmap.height);
      if (maxDim < 1) return null;
      const ratio = maxDim > MAX_IMAGE_LONG_EDGE ? MAX_IMAGE_LONG_EDGE / maxDim : 1;
      const w = Math.max(1, Math.round(bitmap.width * ratio));
      const h = Math.max(1, Math.round(bitmap.height * ratio));
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(bitmap, 0, 0, w, h);
      const outBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
      const outBytes = new Uint8Array(await outBlob.arrayBuffer());
      return { bytes: outBytes, mimeType: 'image/jpeg' };
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  }
}

/**
 * Fetch a remote webpage image safely from the MV3 background worker (avoiding CORS tainting
 * while enforcing SSRF URL checks, automatic AVIF/BMP transcode, and a strict byte limit).
 */
export async function fetchSafeRemoteImage(
  rawUrl: string,
  signal?: AbortSignal,
  fetchOrOptions?:
    | ((input: string, init?: RequestInit) => Promise<Response>)
    | FetchRemoteImageOptions,
): Promise<ParsedImagePayload> {
  const opts: FetchRemoteImageOptions =
    typeof fetchOrOptions === 'function' ? { fetchImpl: fetchOrOptions } : (fetchOrOptions ?? {});
  const fetchImpl = opts.fetchImpl ?? ((i, init) => fetch(i, init));
  const credentials = opts.credentials ?? 'omit';

  const safeInitial = parseHttpUrl(rawUrl);
  const response = await fetchImpl(safeInitial.toString(), {
    credentials,
    referrerPolicy: 'no-referrer',
    redirect: 'follow',
    signal,
  });

  if (response.type === 'opaqueredirect') {
    throw new SafeUserError(t('error.image.invalid'));
  }

  if (response.url) {
    try {
      parseHttpUrl(response.url);
    } catch {
      await response.body?.cancel?.().catch(() => {});
      throw new SafeUserError(t('error.image.invalid'));
    }
  }

  if (!response.ok) {
    await response.body?.cancel?.().catch(() => {});
    throw new SafeUserError(t('error.image.fetchFailed', { status: response.status }));
  }

  const rawBytes = await readBoundedBytes(response, MAX_REMOTE_IMAGE_BYTES);
  const contentType = response.headers.get('content-type');
  const detectedMime = detectImageMimeType(rawBytes, contentType);
  let normalized: { bytes: Uint8Array; mimeType: ImageMimeType };
  if (detectedMime) {
    normalized = await maybeDownscaleInWorker(rawBytes, detectedMime);
  } else {
    const transcoded = await transcodeDecodableImageToJpeg(rawBytes, contentType);
    if (!transcoded) {
      throw new SafeUserError(t('error.image.invalid'));
    }
    normalized = transcoded;
  }

  const data = bytesToBase64(normalized.bytes);
  if (data.length > MAX_IMAGE_DATA_URL_BASE64_CHARS) {
    throw new SafeUserError(t('error.image.tooLarge'));
  }
  return { mimeType: normalized.mimeType, data };
}

export interface VisibleCropRect {
  left: number;
  top: number;
  width: number;
  height: number;
  dpr: number;
}

/**
 * Crop a visible-tab PNG screenshot to an `<img>`'s viewport bounding rect inside the MV3
 * background worker. Used as an unobstructed L5 fallback for strict anti-hotlink CDNs when
 * the user has granted `activeTab` without adding any new manifest permissions.
 */
export async function cropCapturedTabDataUrl(
  screenshotDataUrl: string,
  rect: VisibleCropRect,
): Promise<string> {
  if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas === 'undefined') {
    throw new SafeUserError(t('error.image.invalid'));
  }
  const parsed = parseImageDataUrl(screenshotDataUrl);
  const rawStr = atob(parsed.data);
  const bytes = new Uint8Array(rawStr.length);
  for (let i = 0; i < rawStr.length; i++) bytes[i] = rawStr.charCodeAt(i);

  const blob = new Blob([bytes], { type: parsed.mimeType });
  const bitmap = await createImageBitmap(blob);
  try {
    const dpr = Number.isFinite(rect.dpr) && rect.dpr > 0 && rect.dpr <= 6 ? rect.dpr : 1;
    const sx = Math.max(0, Math.min(bitmap.width - 1, Math.round(rect.left * dpr)));
    const sy = Math.max(0, Math.min(bitmap.height - 1, Math.round(rect.top * dpr)));
    const sw = Math.max(1, Math.min(bitmap.width - sx, Math.round(rect.width * dpr)));
    const sh = Math.max(1, Math.min(bitmap.height - sy, Math.round(rect.height * dpr)));
    if (sw < 24 || sh < 24) {
      throw new SafeUserError(t('error.image.invalid'));
    }

    const longest = Math.max(sw, sh);
    const scale = longest > MAX_IMAGE_LONG_EDGE ? MAX_IMAGE_LONG_EDGE / longest : 1;
    const dw = Math.max(1, Math.round(sw * scale));
    const dh = Math.max(1, Math.round(sh * scale));

    const canvas = new OffscreenCanvas(dw, dh);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new SafeUserError(t('error.image.invalid'));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, dw, dh);
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, dw, dh);
    const outBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.88 });
    const outBytes = new Uint8Array(await outBlob.arrayBuffer());
    const b64 = bytesToBase64(outBytes);
    if (b64.length > MAX_IMAGE_DATA_URL_BASE64_CHARS) {
      throw new SafeUserError(t('error.image.tooLarge'));
    }
    return `data:image/jpeg;base64,${b64}`;
  } finally {
    bitmap.close();
  }
}
