import type { PlayerSnapshot } from '@bym/types';
import { describe, expect, it } from 'vitest';
import { buildDiscordActivity, resolveDiscordShareServerUrl } from './discord-rpc.ts';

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

  it('adds sync badge and "Слушать вместе" join button when connected to a sync room', () => {
    const activity = buildDiscordActivity(baseSnapshot, {
      roomId: 'sync-abc123',
      serverUrl: 'https://cool-cat.trycloudflare.com/',
      nowMs: 1_700_000_000_000,
    });

    expect(activity?.assets.small_image).toBe('https://img.icons8.com/fluency/48/synchronize.png');
    expect(activity?.assets.small_text).toBe('В синхронизации: sync-abc123');
    expect(activity?.buttons).toEqual([
      {
        label: 'Слушать вместе',
        url: 'https://cool-cat.trycloudflare.com/join?room=sync-abc123&server=https%3A%2F%2Fcool-cat.trycloudflare.com',
      },
    ]);
  });

  it('prefers public tunnel URL when synced to localhost, and preserves remote server URLs', () => {
    expect(
      resolveDiscordShareServerUrl('http://127.0.0.1:19091', 'https://my-tunnel.trycloudflare.com'),
    ).toBe('https://my-tunnel.trycloudflare.com');
    expect(
      resolveDiscordShareServerUrl(
        'https://friend-tunnel.trycloudflare.com',
        'https://my-tunnel.trycloudflare.com',
      ),
    ).toBe('https://friend-tunnel.trycloudflare.com');
    expect(resolveDiscordShareServerUrl(null, null)).toBe('http://localhost:3000');
  });
});
