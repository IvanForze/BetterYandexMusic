import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildId3v2TagBuffer,
  downloadTrackNatively,
  normalizeCoverArtUrl,
  resolveAudioExtension,
  resolveSafeDownloadTarget,
  sanitizePathSegment,
} from './native-downloader.ts';

describe('Electron native-downloader security & helpers', () => {
  it('sanitizes traversal segments, backslashes, and Windows reserved names', () => {
    expect(sanitizePathSegment('../../etc/passwd', 'Track')).toBe('passwd');
    expect(sanitizePathSegment('..\\..\\evil.mp3', 'Track')).toBe('evil.mp3');
    expect(sanitizePathSegment('NUL', 'Track')).toBe('Track');
    expect(sanitizePathSegment('Artist: Name?*', 'Artist')).toBe('Artist_ Name__');
  });

  it('enforces directory containment when resolving safe download targets', () => {
    const base = path.resolve('/tmp/bym-downloads');
    const resolved = resolveSafeDownloadTarget({
      baseDir: base,
      subFolder: '../../outside',
      fileName: '../sneaky/01. Track.flac',
    });

    expect(resolved.targetDir.startsWith(`${base}${path.sep}`)).toBe(true);
    expect(resolved.targetFilePath.startsWith(`${resolved.targetDir}${path.sep}`)).toBe(true);
    expect(resolved.safeFileName).toBe('01. Track.flac');
  });

  it('normalizes Yandex Music cover URIs and audio extensions', () => {
    expect(normalizeCoverArtUrl('avatars.yandex.net/get-music-content/1/2/%%')).toBe(
      'https://avatars.yandex.net/get-music-content/1/2/orig',
    );
    expect(normalizeCoverArtUrl('//avatars.yandex.net/img.jpg')).toBe(
      'https://avatars.yandex.net/img.jpg',
    );
    expect(resolveAudioExtension('flac-mp4')).toBe('flac');
    expect(resolveAudioExtension('aac')).toBe('m4a');
    expect(resolveAudioExtension('mp3')).toBe('mp3');
  });

  it('builds ID3v2.3 buffer with text frames and embedded JPEG cover', () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
    const tag = buildId3v2TagBuffer(
      { title: 'Test', artist: 'Artist', album: 'Album', year: '2026' },
      jpeg,
    );
    expect(tag.subarray(0, 3).toString('ascii')).toBe('ID3');
    expect(tag.toString('latin1')).toContain('image/jpeg');
    expect(tag.toString('latin1')).toContain('TIT2');
  });

  it('blocks SSRF / disallowed URLs in native track downloads', async () => {
    const res = await downloadTrackNatively({
      downloadInfo: {
        url: 'http://169.254.169.254/latest/meta-data',
        codec: 'mp3',
      },
      metadata: {
        trackId: '1',
        title: 'Test',
        artist: 'Artist',
      },
    });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('Blocked proxy request');
  });
});
