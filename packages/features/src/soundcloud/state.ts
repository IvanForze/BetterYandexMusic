import { signal } from '@preact/signals';
import type {
  CustomAudioState,
  SoundCloudSearchState,
  SpriteIconIds,
  TrackImportStatus,
} from './types.ts';

export const SOUNDCLOUD_ENABLED_KEY = 'bymSoundcloudEnabled';

export function readSoundcloudEnabled(): boolean {
  try {
    return localStorage.getItem(SOUNDCLOUD_ENABLED_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function saveSoundcloudEnabled(enabled: boolean): void {
  soundcloudEnabledSignal.value = enabled;
  try {
    localStorage.setItem(SOUNDCLOUD_ENABLED_KEY, String(enabled));
  } catch {
    // Ignore storage errors
  }
}

export const soundcloudEnabledSignal = signal<boolean>(readSoundcloudEnabled());

export const INITIAL_CUSTOM_AUDIO_STATE: CustomAudioState = {
  active: false,
  track: null,
  isPlaying: false,
  isLoading: false,
  currentTime: 0,
  duration: 0,
  volume: 0.7,
  artworkBlobUrl: null,
  error: null,
};

export const customAudioStateSignal = signal<CustomAudioState>({ ...INITIAL_CUSTOM_AUDIO_STATE });

export const spriteIconsSignal = signal<SpriteIconIds>({
  play: 'play_filled_l',
  pause: 'pause_filled_l',
  mute: 'volumeMute_xs',
});

export const searchResultsStateSignal = signal<SoundCloudSearchState>({
  query: '',
  status: 'idle',
  tracks: [],
  loadingTrackId: null,
});

export const importStatusMapSignal = signal<Record<string, TrackImportStatus>>({});

export function setTrackImportStatus(trackId: string | number, status: TrackImportStatus): void {
  const key = String(trackId);
  importStatusMapSignal.value = {
    ...importStatusMapSignal.value,
    [key]: status,
  };
}

export function formatTrackDurationMs(durationMs?: number): string {
  if (!durationMs || !Number.isFinite(durationMs) || durationMs <= 0) return '';
  const totalSec = Math.floor(durationMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatPlaybackCount(count?: number): string {
  if (!count || !Number.isFinite(count) || count <= 0) return '';
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${Math.floor(count / 1_000)}K`;
  return String(count);
}
