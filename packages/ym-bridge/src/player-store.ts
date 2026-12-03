import type { CleanupFn, PlayerSnapshot, TrackSnapshot } from '@bym/types';
import { computed, signal } from '@preact/signals';
import { getActivePlayer } from './fiber.ts';
import { extractPlayerSnapshot } from './track.ts';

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

function snapshotsEqual(a: PlayerSnapshot, b: PlayerSnapshot): boolean {
  return (
    a.ready === b.ready &&
    a.isPlaying === b.isPlaying &&
    Math.floor(a.positionSec) === Math.floor(b.positionSec) &&
    Math.floor(a.durationSec) === Math.floor(b.durationSec) &&
    a.track?.id === b.track?.id &&
    a.track?.quality === b.track?.quality &&
    a.track?.bitrate === b.track?.bitrate
  );
}

/**
 * Starts reactive synchronization of Sonata player state into Preact Signals.
 * Uses a single lightweight poll loop shared by all features (instead of per-feature intervals).
 */
export function startPlayerTracking(intervalMs = 500): CleanupFn {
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
