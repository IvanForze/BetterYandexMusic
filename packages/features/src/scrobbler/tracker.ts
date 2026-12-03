import type { PlayerSnapshot } from '@bym/types';
import type { ScrobbleTrack } from './api.ts';

export interface ScrobbleCallbacks {
  onNowPlaying: (track: ScrobbleTrack) => void;
  onScrobble: (track: ScrobbleTrack) => void;
}

const NOW_PLAYING_THRESHOLD_MS = 2_000;
const MIN_SCROBBLE_SEC = 30;
const MAX_SCROBBLE_THRESHOLD_SEC = 240;
const DEFAULT_DURATION_MS = 180_000;
const MAX_TICK_DELTA_MS = 5_000;

/**
 * Pure playback playtime tracker implementing Last.fm & ListenBrainz rules:
 * - Fires `onNowPlaying` after 2 seconds of active playback
 * - Fires `onScrobble` once playtime >= 30s AND >= min(duration / 2, 240s)
 */
export class ScrobbleTracker {
  private currentTrack: ScrobbleTrack | null = null;
  private isPlaying = false;
  private playtimeMs = 0;
  private lastTickAt = 0;
  private nowPlayingSent = false;
  private scrobbled = false;

  constructor(private readonly callbacks: ScrobbleCallbacks) {}

  onSnapshot(snapshot: PlayerSnapshot, nowMs: number = Date.now()): void {
    const track = snapshot.track;
    if (!snapshot.ready || !track) {
      this.reset();
      return;
    }

    const trackChanged = !this.currentTrack || this.currentTrack.id !== track.id;

    if (trackChanged) {
      this.evaluateScrobble();
      this.currentTrack = {
        id: track.id,
        title: track.title,
        artist: track.artist,
        album: track.album,
        durationMs: track.durationMs,
      };
      this.isPlaying = snapshot.isPlaying;
      this.playtimeMs = 0;
      this.lastTickAt = nowMs;
      this.nowPlayingSent = false;
      this.scrobbled = false;
    } else {
      if (this.isPlaying) {
        const delta = nowMs - this.lastTickAt;
        if (delta > 0 && delta < MAX_TICK_DELTA_MS) {
          this.playtimeMs += delta;
        }
      }
      this.isPlaying = snapshot.isPlaying;
      this.lastTickAt = nowMs;
    }

    if (!this.nowPlayingSent && this.playtimeMs >= NOW_PLAYING_THRESHOLD_MS && this.currentTrack) {
      this.nowPlayingSent = true;
      this.callbacks.onNowPlaying(this.currentTrack);
    }

    this.evaluateScrobble();
  }

  reset(): void {
    this.evaluateScrobble();
    this.currentTrack = null;
    this.isPlaying = false;
    this.playtimeMs = 0;
    this.lastTickAt = 0;
    this.nowPlayingSent = false;
    this.scrobbled = false;
  }

  private evaluateScrobble(): void {
    if (!this.currentTrack || this.scrobbled) return;
    const durationSec = (this.currentTrack.durationMs || DEFAULT_DURATION_MS) / 1000;
    const playtimeSec = this.playtimeMs / 1000;
    const thresholdSec = Math.min(durationSec / 2, MAX_SCROBBLE_THRESHOLD_SEC);

    if (playtimeSec >= MIN_SCROBBLE_SEC && playtimeSec >= thresholdSec) {
      this.scrobbled = true;
      this.callbacks.onScrobble(this.currentTrack);
    }
  }
}
