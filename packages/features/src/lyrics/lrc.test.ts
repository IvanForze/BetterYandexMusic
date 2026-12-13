import type { PlatformBridge } from '@bym/platform';
import type { TrackSnapshot } from '@bym/types';
import { describe, expect, it, vi } from 'vitest';
import { LyricsClient, fetchBetterLyrics, normalizeLrclibRecord } from './client.ts';
import {
  cleanTrackQuery,
  findActiveLyricIndex,
  formatDurationLabel,
  hasWordTiming,
  parseLrc,
  parsePlainLyrics,
} from './lrc.ts';
import { parseQrc } from './qrc.ts';
import { shouldUseCustomLyrics } from './state.ts';
import { parseTtml } from './ttml.ts';
import { getLeadVoice } from './voices.ts';

const SAMPLE_TTML = `
  <tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata">
    <body><div>
      <p begin="0:08.000" end="0:10.000">The second line</p>
      <p begin="00:00:02.500" end="4s"><span begin="2500ms" end="3s">To</span><span begin="3s" end="3.5s">day</span> <span begin="3.5s" end="4s">&amp; now</span><span ttm:role="x-translation">Ignored</span></p>
    </div></body>
  </tt>`;

const DUET_TTML = `
  <tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata">
    <head><metadata>
      <ttm:agent xml:id="v1" type="person"><ttm:name type="full">Guest</ttm:name></ttm:agent>
      <ttm:agent xml:id="v2" type="person"><ttm:name type="full">Main</ttm:name></ttm:agent>
    </metadata></head>
    <body>
      <div ttm:agent="v1"><p begin="1s" end="3s"><span begin="1s" end="3s">Hello</span></p></div>
      <div><p begin="2s" end="4s" ttm:agent="v2">The other part</p>
        <p begin="4s" end="5s" ttm:agent="v1 v2">Together</p></div>
    </body>
  </tt>`;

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

  it('preserves word timing and spacing from enhanced LRC', () => {
    expect(parseLrc('[00:02.00]<00:02.00>These <00:02.50>words<00:03.00>')).toEqual([
      {
        time: 2,
        end: 3,
        text: 'These words',
        segments: [
          { text: 'These ', timing: { start: 2, end: 2.5 } },
          { text: 'words', timing: { start: 2.5, end: 3 } },
        ],
      },
    ]);
  });
});

describe('parseTtml', () => {
  it('preserves syllables, text spacing, and line-only timings in playback order', () => {
    expect(parseTtml(SAMPLE_TTML)).toEqual([
      {
        time: 2.5,
        end: 4,
        text: 'Today & now',
        segments: [
          { text: 'To', timing: { start: 2.5, end: 3 } },
          { text: 'day', timing: { start: 3, end: 3.5 } },
          { text: ' ' },
          { text: '& now', timing: { start: 3.5, end: 4 } },
        ],
      },
      { time: 8, end: 10, text: 'The second line' },
    ]);
  });

  it('resolves named, inherited and shared voice annotations', () => {
    const lines = parseTtml(DUET_TTML);
    expect(
      lines.map((line) => [line.voice?.id, line.voice?.name, Boolean(line.voice?.group)]),
    ).toEqual([
      ['v1', 'Guest', false],
      ['v2', 'Main', false],
      ['v1 v2', undefined, true],
    ]);
    expect(getLeadVoice(lines, 'MAIN, Guest')?.id).toBe('v2');
    expect(getLeadVoice(lines.slice(0, 1), 'Main, Guest')).toBeUndefined();
  });
});

describe('parseQrc', () => {
  it('strips recognized singer cues and keeps the attribution for following lyrics', () => {
    const qrc = `<QrcInfos><LyricInfo><Lyric_1 LyricContent="
[1000,200]Guest：(1000,200)
[1200,500]Sing(1200,250) on(1450,250)
[2000,500]Main: (2000,100)Again(2100,400)
[2700,500]I said: go(2700,500)"/></LyricInfo></QrcInfos>`;
    expect(
      parseQrc(qrc, 'Main, Guest').map(({ time, text, voice }) => [time, text, voice?.name]),
    ).toEqual([
      [1.2, 'Sing on', 'Guest'],
      [2.1, 'Again', 'Main'],
      [2.7, 'I said: go', 'Main'],
    ]);
  });
});

describe('fetchBetterLyrics', () => {
  it('looks up TTML with the track signature and treats unavailable responses as a miss', async () => {
    const fetch = vi
      .fn<PlatformBridge['net']['fetch']>()
      .mockResolvedValueOnce({ ok: true, status: 200, body: JSON.stringify({ ttml: SAMPLE_TTML }) })
      .mockResolvedValueOnce({ ok: false, status: 401, body: '' });
    const track = makeTrack();
    const result = await fetchBetterLyrics({ fetch }, track);
    expect(result?.source).toBe('better-lyrics');
    expect(result?.synced[0]?.segments).toHaveLength(4);
    const url = new URL(fetch.mock.calls[0]?.[0].url ?? '');
    expect(url.searchParams.get('al')).toBe(track.album);
    expect(url.searchParams.get('d')).toBe('354');
    expect(await fetchBetterLyrics({ fetch }, track)).toBeNull();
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

describe('LyricsClient', () => {
  it('finds voice annotations from the credited title when a collaboration has different metadata', async () => {
    const fetch = vi
      .fn<PlatformBridge['net']['fetch']>()
      .mockResolvedValueOnce({ ok: false, status: 401, body: '' })
      .mockResolvedValueOnce({ ok: true, status: 200, body: JSON.stringify({ ttml: DUET_TTML }) });
    const result = await new LyricsClient({ fetch }).fetchForTrack(
      makeTrack({ title: 'Bridge', artist: 'Main, Guest' }),
    );

    expect(getLeadVoice(result?.synced ?? [], 'Main, Guest')?.id).toBe('v2');
    expect(fetch).toHaveBeenCalledTimes(2);
    const url = new URL(fetch.mock.calls[1]?.[0].url ?? '');
    expect(url.searchParams.get('s')).toBe('Bridge (feat. Guest)');
    expect(url.searchParams.get('a')).toBe('Main');
  });

  it('falls back to duration-less lookup when exact duration returns 404 and caches result', async () => {
    const fetchMock = vi
      .fn<PlatformBridge['net']['fetch']>()
      .mockResolvedValueOnce({ ok: false, status: 404, body: '' })
      .mockResolvedValueOnce({ ok: false, status: 404, body: '' })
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

    const client = new LyricsClient({ fetch: fetchMock });
    const track = makeTrack({ artist: 'Queen' });

    const first = await client.fetchForTrack(track);
    expect(first?.synced).toEqual([{ time: 1, text: 'Is this the real life?' }]);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls[2]?.[0].url).toContain('duration=354');
    expect(fetchMock.mock.calls[3]?.[0].url).not.toContain('duration=');

    // Second call hits cache without extra network requests
    const second = await client.fetchForTrack(track);
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('prefers real word timings from QRC over TTML with only a timed phrase', async () => {
    const ttml =
      '<tt><body><p begin="4s" end="6s"><span begin="4s" end="6s">Тихо иду</span></p></body></tt>';
    const qrc = `<QrcInfos><LyricInfo><Lyric_1 LyricContent="[ti:Test]
[100,500]Lyrics by：(100,500) Example
[4000,2000]Тихо (4000,500)иду(5200,650)"/></LyricInfo></QrcInfos>`;
    const fetch = vi
      .fn<PlatformBridge['net']['fetch']>()
      .mockResolvedValueOnce({ ok: true, status: 200, body: JSON.stringify({ ttml }) })
      .mockResolvedValueOnce({ ok: true, status: 200, body: JSON.stringify({ lyrics: qrc }) });
    const result = await new LyricsClient({ fetch }).fetchForTrack(makeTrack({ artist: 'Queen' }));

    expect(hasWordTiming(parseTtml(ttml))).toBe(false);
    expect(fetch.mock.calls[1]?.[0].url).toContain('/qq/getLyrics?');
    expect(result?.synced).toEqual([
      {
        time: 4,
        end: 6,
        text: 'Тихо иду',
        segments: [
          { text: 'Тихо ', timing: { start: 4, end: 4.5 } },
          { text: 'иду', timing: { start: 5.2, end: 5.85 } },
        ],
      },
    ]);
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

  it('prefers Lyricsfile word timing and uses the next word or line end when needed', () => {
    const record = {
      syncedLyrics: '[00:05]Test words',
      hasWordSync: true,
      lyricsfile: `lines:
  - text: Test words
    start_ms: 5000
    end_ms: 7000
    words:
      - text: 'Test '
        start_ms: 5000
      - text: words
        start_ms: 5500`,
    };
    expect(normalizeLrclibRecord(record)?.synced).toEqual([
      {
        time: 5,
        end: 7,
        text: 'Test words',
        segments: [
          { text: 'Test ', timing: { start: 5, end: 5.5 } },
          { text: 'words', timing: { start: 5.5, end: 7 } },
        ],
      },
    ]);
    expect(normalizeLrclibRecord({ ...record, lyricsfile: 'lines: [' })?.synced).toEqual([
      { time: 5, text: 'Test words' },
    ]);
  });
});
