import { signal } from '@preact/signals';
import type { GeniusReferent } from './sanitize.ts';

/** Legacy storage key preserved 1:1 for seamless upgrades. */
export const GENIUS_MODE_KEY = 'ymGeniusMode';

export type GeniusLoadStatus = 'idle' | 'loading' | 'loaded' | 'not_found' | 'error';

export interface GeniusState {
  trackId: string | null;
  status: GeniusLoadStatus;
  songId: number | null;
  referents: GeniusReferent[];
  lyricsHtml: string | null;
}

export interface SelectedGeniusAnnotation {
  referentId: string | null;
  quote: string;
}

export function readGeniusMode(): boolean {
  try {
    return localStorage.getItem(GENIUS_MODE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveGeniusMode(enabled: boolean): void {
  geniusModeSignal.value = enabled;
  try {
    localStorage.setItem(GENIUS_MODE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

const INITIAL_GENIUS_STATE: GeniusState = {
  trackId: null,
  status: 'idle',
  songId: null,
  referents: [],
  lyricsHtml: null,
};

export const geniusModeSignal = signal<boolean>(readGeniusMode());
export const geniusStateSignal = signal<GeniusState>(INITIAL_GENIUS_STATE);
export const selectedGeniusAnnotationSignal = signal<SelectedGeniusAnnotation | null>(null);

export function resetGeniusState(): void {
  geniusStateSignal.value = INITIAL_GENIUS_STATE;
  selectedGeniusAnnotationSignal.value = null;
}
