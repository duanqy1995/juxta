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

/**
 * Fetch a remote webpage image safely from the MV3 background worker (avoiding CORS tainting
 * while enforcing SSRF URL checks and a strict byte limit).
 */
export async function fetchSafeRemoteImage(
  rawUrl: string,
  signal?: AbortSignal,
  fetchImpl: (input: string, init?: RequestInit) => Promise<Response> = (i, init) => fetch(i, init),
): Promise<ParsedImagePayload> {
  const safeInitial = parseHttpUrl(rawUrl);
  const response = await fetchImpl(safeInitial.toString(), {
    credentials: 'omit',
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
  const detectedMime = detectImageMimeType(rawBytes, response.headers.get('content-type'));
  if (!detectedMime) {
    throw new SafeUserError(t('error.image.invalid'));
  }

  const normalized = await maybeDownscaleInWorker(rawBytes, detectedMime);
  const data = bytesToBase64(normalized.bytes);
  if (data.length > MAX_IMAGE_DATA_URL_BASE64_CHARS) {
    throw new SafeUserError(t('error.image.tooLarge'));
  }
  return { mimeType: normalized.mimeType, data };
}
