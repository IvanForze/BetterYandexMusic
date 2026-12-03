import type { PlayerSnapshot } from '@bym/types';
import { describe, expect, it } from 'vitest';
import { buildDiscordActivity } from './discord-rpc.ts';

const baseSnapshot: PlayerSnapshot = {
  ready: true,
  isPlaying: true,
  positionSec: 30,
  durationSec: 200,
  track: {
    id: '42',
    title: 'Black Water',
    artist: 'FORTUNA 812',
    album: 'Night Album',
    durationMs: 200_000,
    coverUrl: 'https://avatars.yandex.net/cover/400x400',
    quality: 'lossless',
    codec: 'flac-mp4',
    bitrate: 1411,
    hasLyrics: true,
  },
};

describe('buildDiscordActivity', () => {
  it('builds Listening activity with quality and timestamps when playing', () => {
    const activity = buildDiscordActivity(baseSnapshot, { nowMs: 1_700_000_000_000 });
    expect(activity).toMatchObject({
      details: 'Black Water',
      state: 'от FORTUNA 812 • FLAC (1411 kbps)',
      type: 2,
      assets: {
        large_image: 'https://avatars.yandex.net/cover/400x400',
        large_text: 'Альбом: Night Album',
      },
      timestamps: {
        start: 1_699_999_970,
        end: 1_700_000_170,
      },
    });
  });

  it('prefixes [Пауза] and omits timestamps when paused', () => {
    const activity = buildDiscordActivity({ ...baseSnapshot, isPlaying: false });
    expect(activity?.state).toBe('[Пауза] от FORTUNA 812 • FLAC (1411 kbps)');
    expect(activity?.timestamps).toBeUndefined();
  });

  it('returns null when no track is loaded', () => {
    expect(buildDiscordActivity({ ...baseSnapshot, track: null })).toBeNull();
  });
});
