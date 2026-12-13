import { describe, expect, it } from 'vitest';
import { isAllowedProxyUrl } from './security.ts';

describe('isAllowedProxyUrl', () => {
  it('allows trusted HTTPS endpoints', () => {
    expect(isAllowedProxyUrl('https://api.music.yandex.ru/feed')).toBe(true);
    expect(isAllowedProxyUrl('https://api.music.yandex.net/get-file-info')).toBe(true);
    expect(isAllowedProxyUrl('https://s1.storage.yandex.net/get-mp3/track.flac')).toBe(true);
    expect(isAllowedProxyUrl('https://uploader12o.dst.yandex.net/upload-target/abc')).toBe(true);
    expect(isAllowedProxyUrl('https://avatars.yandex.net/get-music-content/1/2/orig')).toBe(true);
    expect(isAllowedProxyUrl('https://lrclib.net/api/get')).toBe(true);
    expect(isAllowedProxyUrl('https://api.betterlyrics.org/getLyrics?s=example')).toBe(true);
    expect(isAllowedProxyUrl('https://api.betterlyrics.org/qq/getLyrics?s=example')).toBe(true);
    expect(isAllowedProxyUrl('https://api.betterlyrics.org/other')).toBe(false);
    expect(isAllowedProxyUrl('https://api-v2.soundcloud.com/tracks/1')).toBe(true);
    expect(
      isAllowedProxyUrl('https://playback.media-streaming.soundcloud.cloud/abc/playlist.m3u8'),
    ).toBe(true);
    expect(isAllowedProxyUrl('https://api.github.com/repos/foo/bar/releases/latest')).toBe(true);
  });

  it('allows localhost sync server over http', () => {
    expect(isAllowedProxyUrl('http://localhost:3000/health')).toBe(true);
    expect(isAllowedProxyUrl('http://127.0.0.1:3000/health')).toBe(true);
  });

  it('blocks untrusted domains, schemes, and SSRF targets', () => {
    expect(isAllowedProxyUrl('http://music.yandex.ru/')).toBe(false);
    expect(isAllowedProxyUrl('https://evil-yandex.ru/')).toBe(false);
    expect(isAllowedProxyUrl('http://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isAllowedProxyUrl('file:///etc/passwd')).toBe(false);
    expect(isAllowedProxyUrl('javascript:alert(1)')).toBe(false);
  });
});
