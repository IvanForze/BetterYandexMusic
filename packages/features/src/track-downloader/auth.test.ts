import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cleanTokenFormat,
  discoverOAuthTokenFromPage,
  extractTokenFromHeaders,
  getCapturedOAuthToken,
  installNetworkInterceptor,
  resetCapturedOAuthToken,
} from './auth.ts';
import type { TrackStreamInfo } from './types.ts';

describe('track-downloader OAuth & network interceptor', () => {
  afterEach(() => {
    resetCapturedOAuthToken();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('normalizes raw OAuth and Bearer tokens and rejects short/invalid values', () => {
    expect(cleanTokenFormat('y0_AgAAAAB1234567890abcdef')).toBe('OAuth y0_AgAAAAB1234567890abcdef');
    expect(cleanTokenFormat('OAuth y0_AgAAAAB1234567890abcdef')).toBe(
      'OAuth y0_AgAAAAB1234567890abcdef',
    );
    expect(cleanTokenFormat('Bearer "y0_AgAAAAB1234567890abcdef"')).toBe(
      'OAuth y0_AgAAAAB1234567890abcdef',
    );
    expect(cleanTokenFormat('short')).toBeNull();
    expect(cleanTokenFormat(null)).toBeNull();
  });

  it('extracts Authorization header from Headers, tuple arrays, and plain objects', () => {
    const h = new Headers({ Authorization: 'OAuth y0_1234567890abcdef' });
    expect(extractTokenFromHeaders(h)).toBe('OAuth y0_1234567890abcdef');
    expect(extractTokenFromHeaders([['authorization', 'Bearer y0_1234567890abcdef']])).toBe(
      'OAuth y0_1234567890abcdef',
    );
    expect(extractTokenFromHeaders({ Authorization: 'y0_1234567890abcdef' })).toBe(
      'OAuth y0_1234567890abcdef',
    );
  });

  it('discovers Yandex Music native oauth token from localStorage without duplicating it to storage', () => {
    localStorage.setItem('oauth', JSON.stringify({ value: 'y0_AgAAAAB9876543210abcdef' }));
    const token = discoverOAuthTokenFromPage();
    expect(token).toBe('OAuth y0_AgAAAAB9876543210abcdef');
    expect(localStorage.getItem('__ym_captured_oauth_token')).toBeNull();
    expect(sessionStorage.getItem('__ym_captured_oauth_token')).toBeNull();
  });

  it('intercepts fetch Authorization headers and /get-file-info responses and cleans up cleanly', async () => {
    const origFetch = window.fetch;
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          downloadInfo: {
            url: 'https://s1.storage.yandex.net/track.flac',
            key: '00112233445566778899aabbccddeeff',
            codec: 'flac',
            bitrate: 1411,
            quality: 'lossless',
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    window.fetch = mockFetch;

    const captured: TrackStreamInfo[] = [];
    const cleanup = installNetworkInterceptor((info) => captured.push(info));

    try {
      await window.fetch('https://api.music.yandex.net/get-file-info?trackId=998877', {
        headers: { Authorization: 'OAuth y0_AgAAAAintercepted12345' },
      });

      // Allow async response clone JSON parsing microtask to flush
      await new Promise((r) => setTimeout(r, 10));

      expect(getCapturedOAuthToken()).toBe('OAuth y0_AgAAAAintercepted12345');
      expect(captured).toHaveLength(1);
      expect(captured[0]).toMatchObject({
        trackId: '998877',
        url: 'https://s1.storage.yandex.net/track.flac',
        codec: 'flac',
        quality: 'lossless',
      });
    } finally {
      cleanup();
      expect(window.fetch).toBe(mockFetch);
      window.fetch = origFetch;
    }
  });
});
