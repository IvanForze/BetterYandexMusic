import { getActivePlayer, getSonataCore } from './fiber.ts';
import { YM_SELECTORS } from './selectors.ts';

interface ExtendedPlayerState {
  exponentVolume?: { value?: number };
}

interface ExtendedSonataPlayer {
  setVolume?: (vol: number) => void;
  pause?: () => void;
  setProgress?: (seconds: number) => void;
  resume?: () => Promise<void> | void;
}

interface ExtendedPlaybackController {
  pause?: () => void;
  setVolume?: (vol: number) => void;
  volume?: number;
  volumeControl?: {
    volume?: number;
    setVolume?: (vol: number) => void;
  };
}

interface LegacyExternalApi {
  getVolume?: () => number;
  setVolume?: (vol: number) => void;
  pause?: () => void;
}

function getExternalApi(): LegacyExternalApi | undefined {
  return (window as unknown as { externalAPI?: LegacyExternalApi }).externalAPI;
}

/**
 * Reads the current Yandex Music volume on the exponent UI slider scale (0.0 – 1.0).
 */
export function getNativeVolume(): number {
  try {
    const activePlayer = getActivePlayer();
    const playerState = activePlayer?.playbackState?.playerState as ExtendedPlayerState | undefined;
    const expVol = playerState?.exponentVolume?.value;
    if (typeof expVol === 'number') return expVol;

    const controller = getSonataCore()?.playbackController as
      | ExtendedPlaybackController
      | undefined;
    if (typeof controller?.volumeControl?.volume === 'number') {
      return controller.volumeControl.volume;
    }
    if (typeof controller?.volume === 'number') {
      return controller.volume;
    }

    const extVol = getExternalApi()?.getVolume?.();
    if (typeof extVol === 'number') return extVol;
  } catch {
    // Fall through to DOM/localStorage fallbacks
  }

  const nativeAudio = document.querySelector<HTMLMediaElement>(
    'audio:not(#ym-sync-custom-audio), video:not(#ym-sync-custom-audio)',
  );
  if (nativeAudio) {
    return nativeAudio.volume;
  }

  try {
    const stored = localStorage.getItem('volume') ?? localStorage.getItem('player-volume');
    if (stored !== null) {
      const parsed = Number.parseFloat(stored);
      if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) {
        if (parsed === 0) return 0;
        return Math.max(0, Math.min(1, 1 + Math.log10(parsed) / 2));
      }
    }
  } catch {
    // Ignore storage errors
  }

  return 0.7;
}

/**
 * Sets Yandex Music player volume using exponent scale (0.0 – 1.0),
 * translating to Yandex Music's internal linear scale `10^(2 * (v - 1))`.
 */
export function setNativeVolume(exponentVolume: number): void {
  const clamped = Math.max(0, Math.min(1, exponentVolume));
  const linearVol = clamped === 0 ? 0 : Math.max(0, Math.min(1, 10 ** (2 * (clamped - 1))));

  try {
    const activePlayer = getActivePlayer() as ExtendedSonataPlayer | null;
    if (activePlayer?.setVolume) {
      activePlayer.setVolume(linearVol);
    } else {
      const controller = getSonataCore()?.playbackController as
        | ExtendedPlaybackController
        | undefined;
      if (controller?.setVolume) {
        controller.setVolume(linearVol);
      } else if (controller?.volumeControl?.setVolume) {
        controller.volumeControl.setVolume(linearVol);
      }
    }
    getExternalApi()?.setVolume?.(linearVol);
  } catch {
    // Ignore Sonata errors
  }

  const nativeAudio = document.querySelector<HTMLMediaElement>(
    'audio:not(#ym-sync-custom-audio), video:not(#ym-sync-custom-audio)',
  );
  if (nativeAudio) {
    nativeAudio.volume = clamped;
  }

  const customAudio = document.getElementById('ym-sync-custom-audio') as HTMLAudioElement | null;
  if (customAudio) {
    customAudio.volume = clamped;
  }

  try {
    localStorage.setItem('volume', String(linearVol));
    localStorage.setItem('player-volume', String(linearVol));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Pauses Yandex Music playback via Sonata, falling back to externalAPI or DOM button.
 */
export function pauseNativePlayback(): boolean {
  const customAudio = document.getElementById('ym-sync-custom-audio') as HTMLAudioElement | null;
  let pausedCustom = false;
  if (customAudio && !customAudio.paused) {
    customAudio.pause();
    pausedCustom = true;
  }

  try {
    const activePlayer = getActivePlayer() as ExtendedSonataPlayer | null;
    if (activePlayer?.pause) {
      activePlayer.pause();
      return true;
    }

    const controller = getSonataCore()?.playbackController as
      | ExtendedPlaybackController
      | undefined;
    if (controller?.pause) {
      controller.pause();
      return true;
    }

    const ext = getExternalApi();
    if (ext?.pause) {
      ext.pause();
      return true;
    }
  } catch {
    // Fall through to DOM button click
  }

  const pauseBtn = document.querySelector<HTMLButtonElement>(YM_SELECTORS.playerPauseButton);
  if (pauseBtn) {
    const label = pauseBtn.getAttribute('aria-label') ?? '';
    if (label === 'Пауза' || label === 'Pause') {
      pauseBtn.click();
      return true;
    }
  }
  return pausedCustom;
}

/**
 * Seeks Yandex Music playback to the given timestamp (in seconds) and optionally resumes playback.
 */
export function seekNativePlayback(seconds: number, resumeIfPaused = true): boolean {
  const targetSec = Math.max(0, seconds);
  try {
    const activePlayer = getActivePlayer() as ExtendedSonataPlayer | null;
    if (activePlayer?.setProgress) {
      activePlayer.setProgress(targetSec);
      if (resumeIfPaused && activePlayer.resume) {
        void Promise.resolve(activePlayer.resume()).catch(() => {});
      }
      return true;
    }
  } catch {
    // Fall through to native audio element
  }

  const nativeAudio = document.querySelector<HTMLMediaElement>(
    'audio:not(#ym-sync-custom-audio), video:not(#ym-sync-custom-audio)',
  );
  if (nativeAudio && Number.isFinite(nativeAudio.duration)) {
    nativeAudio.currentTime = Math.min(targetSec, nativeAudio.duration);
    if (resumeIfPaused && nativeAudio.paused) {
      void nativeAudio.play().catch(() => {});
    }
    return true;
  }

  return false;
}

function dispatchNativeClick(el: Element): void {
  el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
  if (el instanceof HTMLElement) {
    el.click();
  }
}

/**
 * Returns true if Yandex Music's native desktop fullscreen player is currently open.
 */
export function isFullscreenOpen(): boolean {
  return Boolean(document.querySelector(YM_SELECTORS.fullscreenRoot));
}

/**
 * Opens Yandex Music's native fullscreen player by clicking the dedicated button or player cover.
 */
export function openNativeFullscreen(): boolean {
  const dedicatedBtn = document.querySelector(YM_SELECTORS.fullscreenOpenButton);
  if (dedicatedBtn) {
    dispatchNativeClick(dedicatedBtn);
    return true;
  }

  const coverImg = document.querySelector(
    '[class*="AlbumCover_coverContainer"] img, [class*="VibePlayerBar_"] [class*="AlbumCover_cover"] img',
  );
  if (coverImg) {
    dispatchNativeClick(coverImg);
    return true;
  }

  const coverContainer = document.querySelector(
    '[class*="coverContainer"], [class*="PlayerBarDesktopWithBackgroundProgressBar_coverContainer"]',
  );
  const coverBtn = coverContainer?.querySelector('button');
  if (coverBtn) {
    dispatchNativeClick(coverBtn);
    return true;
  }

  const fallbacks = [
    '[class*="PlayerBarDesktop_cover"]',
    '[class*="PlayerBar_cover"]',
    '[class*="PlayerBar_trackCover"]',
    '[class*="VibePlayerBar_cover"]',
    '[class*="PlayerBarDesktop_root"] img',
    '[class*="PlayerBar_"] img',
    '[class*="VibePlayerBar_"] img',
  ];
  for (const selector of fallbacks) {
    const el = document.querySelector(selector);
    if (!el) continue;
    let current: Element | null = el;
    for (let i = 0; i < 5 && current && current !== document.body; i++) {
      dispatchNativeClick(current);
      current = current.parentElement;
    }
    return true;
  }

  return false;
}

/**
 * Toggles Yandex Music's native desktop fullscreen player.
 */
export function toggleNativeFullscreen(): boolean {
  if (isFullscreenOpen()) {
    const closeBtn = document.querySelector(YM_SELECTORS.fullscreenCloseButton);
    if (closeBtn) {
      dispatchNativeClick(closeBtn);
      return true;
    }
  }
  return openNativeFullscreen();
}
