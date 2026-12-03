import { signal } from '@preact/signals';

/** Legacy storage key preserved 1:1 for seamless upgrades. */
export const CUSTOM_LYRICS_VISIBLE_KEY = 'ymCustomLyricsVisible';

export function readCustomLyricsVisible(): boolean {
  try {
    return localStorage.getItem(CUSTOM_LYRICS_VISIBLE_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function saveCustomLyricsVisible(visible: boolean): void {
  fullscreenCustomLyricsVisibleSignal.value = visible;
  try {
    localStorage.setItem(CUSTOM_LYRICS_VISIBLE_KEY, visible ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

export const fullscreenCustomLyricsVisibleSignal = signal<boolean>(readCustomLyricsVisible());
export const fullscreenOpenSignal = signal<boolean>(false);
export const fullscreenRootSignal = signal<HTMLElement | null>(null);
