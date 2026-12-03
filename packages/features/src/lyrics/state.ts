import type { TrackSnapshot } from '@bym/types';
import { playerSnapshot } from '@bym/ym-bridge';
import { computed, signal } from '@preact/signals';
import type { LyricsResult } from './client.ts';
import { findActiveLyricIndex } from './lrc.ts';

export type CustomLyricsMode = 'disabled' | 'fallback' | 'always';

export type LyricsLoadStatus =
  | 'idle'
  | 'loading'
  | 'synced'
  | 'plain'
  | 'instrumental'
  | 'not_found'
  | 'error';

export interface LyricsState {
  trackId: string | null;
  status: LyricsLoadStatus;
  result: LyricsResult | null;
  errorMessage: string | null;
}

/** Legacy storage key preserved 1:1 for seamless upgrades. */
export const CUSTOM_LYRICS_MODE_KEY = 'ymCustomLyricsMode';

const VALID_MODES: ReadonlySet<string> = new Set(['disabled', 'fallback', 'always']);

export function readCustomLyricsMode(): CustomLyricsMode {
  try {
    const raw = localStorage.getItem(CUSTOM_LYRICS_MODE_KEY);
    if (raw && VALID_MODES.has(raw)) {
      return raw as CustomLyricsMode;
    }
  } catch {
    // Ignore storage errors
  }
  return 'fallback';
}

export function saveCustomLyricsMode(mode: CustomLyricsMode): void {
  lyricsModeSignal.value = mode;
  try {
    localStorage.setItem(CUSTOM_LYRICS_MODE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

export function shouldUseCustomLyrics(
  mode: CustomLyricsMode,
  track: TrackSnapshot | null,
): boolean {
  if (!track || mode === 'disabled') return false;
  if (mode === 'always') return true;
  return !track.hasLyrics;
}

const INITIAL_LYRICS_STATE: LyricsState = {
  trackId: null,
  status: 'idle',
  result: null,
  errorMessage: null,
};

export const lyricsModeSignal = signal<CustomLyricsMode>(readCustomLyricsMode());
export const lyricsStateSignal = signal<LyricsState>(INITIAL_LYRICS_STATE);
export const lyricsPopoverOpenSignal = signal<boolean>(false);
export const lyricsPopoverAnchorSignal = signal<HTMLElement | null>(null);
export const lyricsPopoverForceSearchSignal = signal<boolean>(false);

export const activeLyricIndexSignal = computed<number>(() => {
  const state = lyricsStateSignal.value;
  if (state.status !== 'synced' || !state.result) return -1;
  const snap = playerSnapshot.value;
  if (!snap.track || snap.track.id !== state.trackId) return -1;
  return findActiveLyricIndex(state.result.synced, snap.positionSec);
});

export function resetLyricsState(): void {
  lyricsStateSignal.value = INITIAL_LYRICS_STATE;
}
