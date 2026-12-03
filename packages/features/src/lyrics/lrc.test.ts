import type { PlatformBridge } from '@bym/platform';
import type { TrackSnapshot } from '@bym/types';
import { describe, expect, it, vi } from 'vitest';
import { LrclibClient, normalizeLrclibRecord } from './client.ts';
import {
  cleanTrackQuery,
  findActiveLyricIndex,
  formatDurationLabel,
  parseLrc,
  parsePlainLyrics,
} from './lrc.ts';
import { shouldUseCustomLyrics } from './state.ts';

function makeTrack(overrides: Partial<TrackSnapshot> = {}): TrackSnapshot {
  return {
    id: 'track-1',
    title: 'Bohemian Rhapsody (Remastered 2011)',
    artist: 'Queen, Guest',
    album: 'A Night at the Opera',
    durationMs: 354_000,
    coverUrl: 'https://example.com/cover.jpg',
    quality: 'lossless',
    codec: 'flac',
    bitrate: 1000,
    hasLyrics: false,
    ...overrides,
  };
}

describe('parseLrc', () => {
  it('parses standard timestamps and sorts chronologically', () => {
    const lrc = [
      '[00:12.50]Second line',
      '[00:05.00]First line',
      '[01:02.125]Third line',
      '[ar:Artist Name]',
      '[00:20.00]   ',
    ].join('\n');

    const lines = parseLrc(lrc);
    expect(lines).toEqual([
      { time: 5, text: 'First line' },
      { time: 12.5, text: 'Second line' },
      { time: 62.125, text: 'Third line' },
    ]);
  });

  it('expands multiple timestamps on the same line', () => {
    const lines = parseLrc('[00:10.00][01:10.50]Chorus');
    expect(lines).toEqual([
      { time: 10, text: 'Chorus' },
      { time: 70.5, text: 'Chorus' },
    ]);
  });

  it('returns empty array for blank input', () => {
    expect(parseLrc('')).toEqual([]);
  });
});

describe('parsePlainLyrics', () => {
  it('splits lines and normalizes CRLF', () => {
    expect(parsePlainLyrics('Line 1\r\n\r\n  Line 2  ')).toEqual(['Line 1', '', 'Line 2']);
  });
});

describe('cleanTrackQuery', () => {
  it('strips parenthetical edition/feat noise and keeps primary artist', () => {
    expect(
      cleanTrackQuery('Song Name (feat. Someone) [Remastered 2020]', 'Artist A, Artist B'),
    ).toEqual({
      title: 'Song Name',
      artist: 'Artist A',
    });
  });

  it('falls back to original title if cleaning would leave empty string', () => {
    expect(cleanTrackQuery('(Remastered)', 'Artist')).toEqual({
      title: '(Remastered)',
      artist: 'Artist',
    });
  });
});

describe('findActiveLyricIndex', () => {
  const lines = [
    { time: 5, text: 'A' },
    { time: 10.5, text: 'B' },
    { time: 20, text: 'C' },
  ];

  it('returns -1 before the first timestamp', () => {
    expect(findActiveLyricIndex(lines, 0)).toBe(-1);
    expect(findActiveLyricIndex(lines, 4.99)).toBe(-1);
  });

  it('finds exact and intermediate active indices', () => {
    expect(findActiveLyricIndex(lines, 5)).toBe(0);
    expect(findActiveLyricIndex(lines, 10.49)).toBe(0);
    expect(findActiveLyricIndex(lines, 10.5)).toBe(1);
    expect(findActiveLyricIndex(lines, 99)).toBe(2);
  });
});

describe('formatDurationLabel', () => {
  it('formats seconds as m:ss', () => {
    expect(formatDurationLabel(65)).toBe('1:05');
    expect(formatDurationLabel(215.4)).toBe('3:35');
    expect(formatDurationLabel(0)).toBe('');
    expect(formatDurationLabel(undefined)).toBe('');
  });
});

describe('shouldUseCustomLyrics', () => {
  it('respects disabled, fallback, and always modes', () => {
    const withNative = makeTrack({ hasLyrics: true });
    const withoutNative = makeTrack({ hasLyrics: false });

    expect(shouldUseCustomLyrics('disabled', withoutNative)).toBe(false);
    expect(shouldUseCustomLyrics('fallback', withNative)).toBe(false);
    expect(shouldUseCustomLyrics('fallback', withoutNative)).toBe(true);
    expect(shouldUseCustomLyrics('always', withNative)).toBe(true);
    expect(shouldUseCustomLyrics('always', null)).toBe(false);
  });
});

describe('LrclibClient', () => {
  it('falls back to duration-less lookup when exact duration returns 404 and caches result', async () => {
    const fetchMock = vi
      .fn<PlatformBridge['net']['fetch']>()
      .mockResolvedValueOnce({ ok: false, status: 404, body: '' })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        body: JSON.stringify({
          trackName: 'Bohemian Rhapsody',
          artistName: 'Queen',
          duration: 355,
          syncedLyrics: '[00:01.00]Is this the real life?',
        }),
      });

    const client = new LrclibClient({ fetch: fetchMock });
    const track = makeTrack();

    const first = await client.fetchForTrack(track);
    expect(first?.synced).toEqual([{ time: 1, text: 'Is this the real life?' }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0].url).toContain('duration=354');
    expect(fetchMock.mock.calls[1]?.[0].url).not.toContain('duration=');

    // Second call hits cache without extra network requests
    const second = await client.fetchForTrack(track);
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('normalizes instrumental records cleanly', () => {
    const res = normalizeLrclibRecord({
      trackName: 'Intro',
      artistName: 'Band',
      instrumental: true,
    });
    expect(res?.instrumental).toBe(true);
    expect(res?.synced).toEqual([]);
  });
});
