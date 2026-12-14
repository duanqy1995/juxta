import { describe, expect, it, vi } from 'vitest';
import {
  bytesToBase64,
  detectImageMimeType,
  fetchSafeRemoteImage,
  parseImageDataUrl,
} from '@/lib/llm/image-payload';

describe('image-payload helpers', () => {
  it('parses valid base64 data URLs and rejects invalid or oversized payloads', () => {
    const parsed = parseImageDataUrl('data:image/jpeg;base64,QUJDRA==');
    expect(parsed).toEqual({ mimeType: 'image/jpeg', data: 'QUJDRA==' });

    expect(() => parseImageDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toThrow();
    expect(() => parseImageDataUrl('https://example.com/a.png')).toThrow();
    expect(() => parseImageDataUrl('data:image/png;base64,')).toThrow();
  });

  it('detects image MIME types via magic bytes and rejects HTML payloads', () => {
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const webpBytes = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x12, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    const htmlBytes = new TextEncoder().encode('<html><body>login</body></html>');

    expect(detectImageMimeType(jpegBytes, 'application/octet-stream')).toBe('image/jpeg');
    expect(detectImageMimeType(pngBytes, null)).toBe('image/png');
    expect(detectImageMimeType(webpBytes, 'application/octet-stream')).toBe('image/webp');
    expect(detectImageMimeType(htmlBytes, 'text/html')).toBeNull();
  });

  it('fetches safe remote images, supports credentialed fallback with no-referrer, and blocks SSRF redirects', async () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02]);
    const okFetch = vi.fn().mockResolvedValue(
      new Response(pngBytes, {
        status: 200,
        headers: { 'content-type': 'image/png' },
      }),
    );

    const payload = await fetchSafeRemoteImage('https://example.com/fig1.png', undefined, okFetch);
    expect(payload.mimeType).toBe('image/png');
    expect(payload.data).toBe(bytesToBase64(pngBytes));

    // Credentialed same-site fetch sends credentials:'include' and succeeds on same-site image
    const authFetch = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.credentials !== 'include') {
        return new Response('<html><body>SSO Login</body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      }
      return new Response(pngBytes, {
        status: 200,
        headers: { 'content-type': 'image/png' },
      });
    });
    await expect(
      fetchSafeRemoteImage('https://cdn.example.com/private.png', undefined, { fetchImpl: authFetch }),
    ).rejects.toThrow();
    const authed = await fetchSafeRemoteImage('https://cdn.example.com/private.png', undefined, {
      credentials: 'include',
      fetchImpl: authFetch,
    });
    expect(authed.mimeType).toBe('image/png');
    expect(authFetch).toHaveBeenLastCalledWith(
      'https://cdn.example.com/private.png',
      expect.objectContaining({
        credentials: 'include',
        referrerPolicy: 'no-referrer',
      }),
    );

    // Signed CDN redirect under credentials:'include' (e.g. wiki -> S3/CDN) is allowed when target is safe
    const signedCdnRedirect = new Response(pngBytes, { status: 200 });
    Object.defineProperty(signedCdnRedirect, 'url', {
      value: 'https://cdn.storage-provider.org/signed/fig.png',
    });
    const redirectedAuthed = await fetchSafeRemoteImage('https://cdn.example.com/private.png', undefined, {
      credentials: 'include',
      fetchImpl: vi.fn().mockResolvedValue(signedCdnRedirect),
    });
    expect(redirectedAuthed.mimeType).toBe('image/png');

    // Blocked metadata URL before fetch
    await expect(
      fetchSafeRemoteImage('http://169.254.169.254/latest/meta-data/', undefined, okFetch),
    ).rejects.toThrow();

    // Redirected to metadata host -> rejected
    const redirectResponse = new Response(pngBytes, { status: 200 });
    Object.defineProperty(redirectResponse, 'url', {
      value: 'http://169.254.169.254/secret.png',
    });
    const badRedirectFetch = vi.fn().mockResolvedValue(redirectResponse);
    await expect(
      fetchSafeRemoteImage('https://example.com/redirect.png', undefined, badRedirectFetch),
    ).rejects.toThrow();
  });
});
