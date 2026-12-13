import type { CleanupFn, PlayerSnapshot, TrackSnapshot } from '@bym/types';
import { computed, signal } from '@preact/signals';
import { getActivePlayer } from './fiber.ts';
import { extractPlayerSnapshot, readPlaybackTiming } from './track.ts';

const EMPTY_SNAPSHOT: PlayerSnapshot = {
  ready: false,
  isPlaying: false,
  positionSec: 0,
  durationSec: 0,
  track: null,
};

export const playerSnapshot = signal<PlayerSnapshot>(EMPTY_SNAPSHOT);
export const playerReady = computed(() => playerSnapshot.value.ready);
export const isPlaying = computed(() => playerSnapshot.value.isPlaying);
export const currentTrack = computed<TrackSnapshot | null>(() => playerSnapshot.value.track);

export function getNativePlaybackTiming() {
  try {
    const player = getActivePlayer();
    if (player) return readPlaybackTiming(player);
  } catch {
    // Keep the last snapshot while Sonata is switching or hydrating.
  }
  return { ...playerSnapshot.peek(), speed: 1 };
}

function snapshotsEqual(a: PlayerSnapshot, b: PlayerSnapshot): boolean {
  return (
    a.ready === b.ready &&
    a.isPlaying === b.isPlaying &&
    (a.isPlaying
      ? Math.round(a.positionSec * 4) === Math.round(b.positionSec * 4)
      : a.positionSec === b.positionSec) &&
    Math.floor(a.durationSec) === Math.floor(b.durationSec) &&
    a.track?.id === b.track?.id &&
    a.track?.hasLyrics === b.track?.hasLyrics &&
    a.track?.quality === b.track?.quality &&
    a.track?.bitrate === b.track?.bitrate
  );
}

/**
 * Starts reactive synchronization of Sonata player state into Preact Signals.
 * Uses a single lightweight poll loop shared by all features (instead of per-feature intervals).
 */
export function startPlayerTracking(intervalMs = 250): CleanupFn {
  const poll = () => {
    try {
      const next = extractPlayerSnapshot(getActivePlayer());
      if (!snapshotsEqual(playerSnapshot.value, next)) {
        playerSnapshot.value = next;
      }
    } catch {
      // Player may be mid-hydration during SPA transitions
    }
  };

  poll();
  const timer = setInterval(poll, intervalMs);
  return () => {
    clearInterval(timer);
  };
}
