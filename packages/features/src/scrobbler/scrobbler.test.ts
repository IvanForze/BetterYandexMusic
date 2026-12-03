import { createHash } from 'node:crypto';
import type { PlayerSnapshot } from '@bym/types';
import { describe, expect, it, vi } from 'vitest';
import { generateLastFmSignature } from './api.ts';
import { md5 } from './md5.ts';
import { ScrobbleTracker } from './tracker.ts';

describe('md5 & Last.fm signature', () => {
  it('matches RFC 1321 test vectors and UTF-8 strings against node:crypto', () => {
    expect(md5('')).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5('abc')).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(md5('message digest')).toBe('f96b697d7cb7938d525a2f31aaf161d0');
    expect(md5('Привет, Яндекс Музыка!')).toBe(
      createHash('md5').update('Привет, Яндекс Музыка!', 'utf8').digest('hex'),
    );
  });

  it('sorts parameters alphabetically and ignores format key', () => {
    const sig = generateLastFmSignature(
      { method: 'auth.getToken', api_key: 'testkey', format: 'json' },
      'mysecret',
    );
    expect(sig).toBe(md5('api_keytestkeymethodauth.getTokenmysecret'));
  });
});

describe('ScrobbleTracker', () => {
  const makeSnap = (id: string, isPlaying: boolean, durationMs = 100_000): PlayerSnapshot => ({
    ready: true,
    isPlaying,
    positionSec: 0,
    durationSec: durationMs / 1000,
    track: {
      id,
      title: `Track ${id}`,
      artist: 'Artist',
      album: 'Album',
      durationMs,
      coverUrl: '',
      quality: '',
      codec: '',
      bitrate: 0,
      hasLyrics: false,
    },
  });

  it('fires Now Playing after 2s and Scrobble once >= 50% (and >= 30s) played', () => {
    const onNowPlaying = vi.fn();
    const onScrobble = vi.fn();
    const tracker = new ScrobbleTracker({ onNowPlaying, onScrobble });

    let t = 1_000_000;
    tracker.onSnapshot(makeSnap('1', true, 100_000), t);
    expect(onNowPlaying).not.toHaveBeenCalled();

    // Advance 3 seconds in 1s ticks
    for (let i = 0; i < 3; i++) {
      t += 1_000;
      tracker.onSnapshot(makeSnap('1', true, 100_000), t);
    }
    expect(onNowPlaying).toHaveBeenCalledTimes(1);
    expect(onScrobble).not.toHaveBeenCalled();

    // Pause for 10s — playtime must not increase
    tracker.onSnapshot(makeSnap('1', false, 100_000), t);
    t += 4_000;
    tracker.onSnapshot(makeSnap('1', false, 100_000), t);
    tracker.onSnapshot(makeSnap('1', true, 100_000), t);

    // Advance 48 more seconds (total >= 50s = 50% of 100s)
    for (let i = 0; i < 48; i++) {
      t += 1_000;
      tracker.onSnapshot(makeSnap('1', true, 100_000), t);
    }
    expect(onScrobble).toHaveBeenCalledTimes(1);

    // Extra playback must not double-scrobble
    t += 1_000;
    tracker.onSnapshot(makeSnap('1', true, 100_000), t);
    expect(onScrobble).toHaveBeenCalledTimes(1);
  });
});
