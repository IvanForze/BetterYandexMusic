import { getNativeVolume, pauseNativePlayback, setNativeVolume } from '@bym/ym-bridge';
import type { SoundCloudClient } from './api.ts';
import { INITIAL_CUSTOM_AUDIO_STATE, customAudioStateSignal } from './state.ts';
import type { SoundCloudTrack } from './types.ts';

export const CUSTOM_AUDIO_ELEMENT_ID = 'ym-sync-custom-audio';

export interface SyncPlayServerState {
  isPause: boolean;
  time: number;
}

/**
 * Controls custom SoundCloud `<audio id="ym-sync-custom-audio">` playback,
 * bi-directional volume synchronization with Yandex Music, and artwork blob lifecycle.
 */
export class CustomAudioController {
  private readonly api: SoundCloudClient;
  private audioEl: HTMLAudioElement | null = null;
  private currentAudioBlobUrl: string | null = null;
  private currentArtworkBlobUrl: string | null = null;
  private lastNonZeroVolume = 0.7;
  private playRequestSeq = 0;
  private suppressNativeStopUntil = 0;

  constructor(api: SoundCloudClient) {
    this.api = api;
  }

  get audioElement(): HTMLAudioElement | null {
    return this.audioEl;
  }

  get isActive(): boolean {
    return customAudioStateSignal.value.active;
  }

  get currentTrack(): SoundCloudTrack | null {
    return customAudioStateSignal.value.track;
  }

  shouldIgnoreNativePlayEvent(): boolean {
    return Date.now() < this.suppressNativeStopUntil;
  }

  private ensureAudioElement(): HTMLAudioElement {
    if (this.audioEl?.isConnected) {
      return this.audioEl;
    }

    const existing = document.getElementById(CUSTOM_AUDIO_ELEMENT_ID) as HTMLAudioElement | null;
    if (existing) {
      this.audioEl = existing;
      return existing;
    }

    const audio = document.createElement('audio');
    audio.id = CUSTOM_AUDIO_ELEMENT_ID;
    audio.style.display = 'none';
    document.body.appendChild(audio);

    audio.addEventListener('timeupdate', () => this.syncPlaybackTime());
    audio.addEventListener('loadedmetadata', () => this.syncPlaybackTime());
    audio.addEventListener('play', () => {
      customAudioStateSignal.value = {
        ...customAudioStateSignal.value,
        isPlaying: true,
        isLoading: false,
      };
    });
    audio.addEventListener('pause', () => {
      customAudioStateSignal.value = {
        ...customAudioStateSignal.value,
        isPlaying: false,
      };
    });
    audio.addEventListener('ended', () => {
      customAudioStateSignal.value = {
        ...customAudioStateSignal.value,
        isPlaying: false,
      };
    });
    audio.addEventListener('volumechange', () => {
      const vol = audio.volume;
      if (vol > 0) this.lastNonZeroVolume = vol;
      if (Math.abs(customAudioStateSignal.value.volume - vol) > 0.001) {
        customAudioStateSignal.value = {
          ...customAudioStateSignal.value,
          volume: vol,
        };
      }
    });

    const initialVol = clampVolume(getNativeVolume());
    audio.volume = initialVol;
    if (initialVol > 0) this.lastNonZeroVolume = initialVol;

    this.audioEl = audio;
    return audio;
  }

  private syncPlaybackTime(): void {
    const audio = this.audioEl;
    const prev = customAudioStateSignal.value;
    if (!audio || !prev.active) return;

    const fallbackDuration = prev.track?.duration ? prev.track.duration / 1000 : 0;
    const duration =
      Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : fallbackDuration;

    customAudioStateSignal.value = {
      ...prev,
      currentTime: audio.currentTime || 0,
      duration,
    };
  }

  private revokeAudioBlob(): void {
    if (this.currentAudioBlobUrl) {
      URL.revokeObjectURL(this.currentAudioBlobUrl);
      this.currentAudioBlobUrl = null;
    }
  }

  private revokeArtworkBlob(): void {
    if (this.currentArtworkBlobUrl) {
      URL.revokeObjectURL(this.currentArtworkBlobUrl);
      this.currentArtworkBlobUrl = null;
    }
  }

  private loadTrackArtwork(track: SoundCloudTrack, requestSeq: number): void {
    this.revokeArtworkBlob();
    const rawUrl = track.artwork_url || track.user?.avatar_url || '';
    if (!rawUrl) return;

    const artUrl = rawUrl.replace('-large', '-t200x200');
    void this.api.fetchImageBlobUrl(artUrl).then((blobUrl) => {
      if (!blobUrl) return;
      if (this.playRequestSeq !== requestSeq || !customAudioStateSignal.value.active) {
        URL.revokeObjectURL(blobUrl);
        return;
      }
      this.currentArtworkBlobUrl = blobUrl;
      customAudioStateSignal.value = {
        ...customAudioStateSignal.value,
        artworkBlobUrl: blobUrl,
      };
    });
  }

  async playTrack(track: SoundCloudTrack, preResolvedStreamUrl?: string): Promise<boolean> {
    const seq = ++this.playRequestSeq;
    const audio = this.ensureAudioElement();

    // Pause native Yandex Music player first and guard against transient Sonata polling races
    this.suppressNativeStopUntil = Date.now() + 1000;
    pauseNativePlayback();

    const nativeVol = clampVolume(getNativeVolume());
    audio.volume = nativeVol;
    if (nativeVol > 0) this.lastNonZeroVolume = nativeVol;

    const fallbackDuration = track.duration ? track.duration / 1000 : 0;
    customAudioStateSignal.value = {
      active: true,
      track,
      isPlaying: false,
      isLoading: true,
      currentTime: 0,
      duration: fallbackDuration,
      volume: nativeVol,
      artworkBlobUrl: null,
      error: null,
    };
    this.loadTrackArtwork(track, seq);

    try {
      const streamUrl = preResolvedStreamUrl ?? (await this.api.getStreamUrl(track));
      if (!streamUrl) {
        throw new Error('Не удалось получить поток SoundCloud');
      }
      const blobUrl = await this.api.fetchAudioBlobUrl(streamUrl);
      if (this.playRequestSeq !== seq) {
        URL.revokeObjectURL(blobUrl);
        return false;
      }

      this.revokeAudioBlob();
      this.currentAudioBlobUrl = blobUrl;

      audio.src = blobUrl;
      audio.currentTime = 0;
      await audio.play();
      return true;
    } catch (err) {
      if (this.playRequestSeq !== seq) return false;
      const message = err instanceof Error ? err.message : 'Ошибка воспроизведения SoundCloud';
      console.error('[BYM SoundCloud] Play failed:', message);
      customAudioStateSignal.value = {
        ...customAudioStateSignal.value,
        isPlaying: false,
        isLoading: false,
        error: message,
      };
      return false;
    }
  }

  togglePlayPause(): void {
    const audio = this.audioEl;
    if (!audio || !customAudioStateSignal.value.active) return;

    if (audio.paused) {
      this.suppressNativeStopUntil = Date.now() + 800;
      pauseNativePlayback();
      const nativeVol = clampVolume(getNativeVolume());
      audio.volume = nativeVol;
      void audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }

  seek(seconds: number): void {
    const audio = this.audioEl;
    if (!audio) return;
    const duration =
      Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : customAudioStateSignal.value.duration;
    const clamped = Math.max(0, Math.min(seconds, duration || seconds));
    audio.currentTime = clamped;
    customAudioStateSignal.value = {
      ...customAudioStateSignal.value,
      currentTime: clamped,
    };
  }

  setVolume(exponentVolume: number, syncNative = true): void {
    const clamped = clampVolume(exponentVolume);
    if (clamped > 0) this.lastNonZeroVolume = clamped;

    if (syncNative) {
      setNativeVolume(clamped);
    }
    if (this.audioEl) {
      this.audioEl.volume = clamped;
    }
    customAudioStateSignal.value = {
      ...customAudioStateSignal.value,
      volume: clamped,
    };
  }

  toggleMute(): void {
    const current = customAudioStateSignal.value.volume;
    if (current > 0) {
      this.lastNonZeroVolume = current;
      this.setVolume(0, true);
    } else {
      this.setVolume(this.lastNonZeroVolume > 0 ? this.lastNonZeroVolume : 0.7, true);
    }
  }

  /**
   * Synchronizes playback of a SoundCloud track for shared listening rooms (`soundcloud:<id>`).
   */
  async syncPlay(scTrackId: string, serverState: SyncPlayServerState): Promise<void> {
    const audio = this.ensureAudioElement();
    const numericId = String(scTrackId)
      .replace(/^soundcloud:/, '')
      .trim();
    if (!numericId) return;

    const nativeVol = clampVolume(getNativeVolume());
    audio.volume = nativeVol;

    const currentTrack = customAudioStateSignal.value.track;
    if (
      customAudioStateSignal.value.active &&
      currentTrack &&
      String(currentTrack.id) === numericId
    ) {
      if (serverState.isPause) {
        if (!audio.paused) audio.pause();
      } else if (audio.paused) {
        this.suppressNativeStopUntil = Date.now() + 800;
        pauseNativePlayback();
        void audio.play().catch(() => {});
      }

      if (Math.abs((audio.currentTime || 0) - serverState.time) > 2) {
        this.seek(serverState.time);
      }
      return;
    }

    const track = await this.api.getTrackInfo(numericId);
    if (!track) return;

    const played = await this.playTrack(track);
    if (!played) return;

    if (Number.isFinite(serverState.time) && serverState.time > 0) {
      this.seek(serverState.time);
    }
    if (serverState.isPause && !audio.paused) {
      audio.pause();
    }
  }

  stop(): void {
    this.playRequestSeq++;
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.removeAttribute('src');
      this.audioEl.load();
    }
    this.revokeAudioBlob();
    this.revokeArtworkBlob();
    customAudioStateSignal.value = { ...INITIAL_CUSTOM_AUDIO_STATE };
  }

  dispose(): void {
    this.stop();
    if (this.audioEl) {
      this.audioEl.remove();
      this.audioEl = null;
    }
  }
}

function clampVolume(vol: number): number {
  if (!Number.isFinite(vol)) return 0.7;
  return Math.max(0, Math.min(1, vol));
}
