import type { SonataPlayer } from '@bym/types';
import { describe, expect, it } from 'vitest';
import { extractPlayerSnapshot, extractTrackSnapshot } from './track.ts';

function mockPlayer(overrides: Partial<SonataPlayer> = {}): SonataPlayer {
  return {
    id: 'MAIN',
    isBlocking: false,
    contextController: {} as SonataPlayer['contextController'],
    queueController: {
      queue: {
        state: {
          currentEntity: {
            value: {
              entity: {
                data: {
                  id: 12345,
                  title: 'Test Song',
                  version: 'Acoustic',
                  durationMs: 215000,
                  artists: [
                    { id: 1, name: 'Artist A' },
                    { id: 2, name: 'Artist B' },
                  ],
                  albums: [{ id: 9, title: 'Album X' }],
                  coverUri: 'avatars.yandex.net/get-music-content/1/cover/%%',
                  hasLyrics: true,
                },
                mediaSourceData: {
                  data: { quality: 'lossless', codec: 'flac', bitrate: 1411 },
                },
              },
            },
          },
        },
      },
    } as SonataPlayer['queueController'],
    playbackState: {
      playerState: {
        status: { value: 'playing' },
        progress: { value: { position: 42.5, duration: 215 } },
      },
    },
    ...overrides,
  } as SonataPlayer;
}

describe('extractTrackSnapshot & extractPlayerSnapshot', () => {
  it('extracts normalized metadata from queueController entity', () => {
    const snap = extractTrackSnapshot(mockPlayer());
    expect(snap).toEqual({
      id: '12345',
      title: 'Test Song (Acoustic)',
      artist: 'Artist A, Artist B',
      album: 'Album X',
      durationMs: 215000,
      coverUrl: 'https://avatars.yandex.net/get-music-content/1/cover/400x400',
      quality: 'lossless',
      codec: 'flac',
      bitrate: 1411,
      hasLyrics: true,
    });
  });

  it('extracts SoundCloud UGC virtual track ID', () => {
    const player = mockPlayer();
    const data = player.queueController.queue.state.currentEntity?.value?.entity?.data;
    if (data) {
      data.trackSource = 'UGC';
      data.filename = 'soundcloud_987654.mp3';
      data.ugcArtistName = 'SC Creator';
    }
    const snap = extractTrackSnapshot(player);
    expect(snap?.id).toBe('soundcloud:987654');
    expect(snap?.artist).toBe('SC Creator');
  });

  it('returns empty snapshot when player is null', () => {
    const state = extractPlayerSnapshot(null);
    expect(state.ready).toBe(false);
    expect(state.track).toBeNull();
  });
});
