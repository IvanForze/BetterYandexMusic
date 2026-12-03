import type { TrackSnapshot } from '@bym/types';
import { describe, expect, it } from 'vitest';
import { formatTrackQuality } from './format.ts';

function makeTrack(overrides: Partial<TrackSnapshot>): TrackSnapshot {
  return {
    id: '1',
    title: 'Song',
    artist: 'Artist',
    album: '',
    durationMs: 180_000,
    coverUrl: '',
    quality: '',
    codec: '',
    bitrate: 0,
    hasLyrics: false,
    ...overrides,
  };
}

describe('formatTrackQuality', () => {
  it('detects FLAC Lossless', () => {
    const res = formatTrackQuality(
      makeTrack({ codec: 'flac-mp4', quality: 'lossless', bitrate: 1411 }),
    );
    expect(res).toEqual({
      codecLabel: 'FLAC',
      bitrateLabel: '1411 kbps',
      tierLabel: 'Lossless',
      tier: 'lossless',
    });
  });

  it('detects HQ MP3 and standard AAC', () => {
    expect(formatTrackQuality(makeTrack({ codec: 'mp3', quality: 'hq', bitrate: 320 }))).toEqual({
      codecLabel: 'MP3',
      bitrateLabel: '320 kbps',
      tierLabel: 'HQ',
      tier: 'hq',
    });

    expect(formatTrackQuality(makeTrack({ codec: 'aac-mp4', quality: 'nq', bitrate: 0 }))).toEqual({
      codecLabel: 'AAC',
      bitrateLabel: '192 kbps',
      tierLabel: 'Standard',
      tier: 'standard',
    });
  });

  it('returns null when codec is unavailable', () => {
    expect(formatTrackQuality(null)).toBeNull();
    expect(formatTrackQuality(makeTrack({ codec: '' }))).toBeNull();
  });
});
